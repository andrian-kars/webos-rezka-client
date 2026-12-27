// Runs the built app with demo data in an old Chrome and uses it like the remote would.
// Usage: node tests/older/chrome-check.mjs CHROME [SCREENSHOT_FOLDER]
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const require = createRequire(import.meta.url)
const { createDispatcher } = require('../../service/dispatch.cjs')
const { createFixtureProvider } = require('../../scripts/fixture-provider.cjs')
const [chrome, shots] = process.argv.slice(2)
const dist = new URL('../../dist/', import.meta.url)
const dispatch = createDispatcher(createFixtureProvider())
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' }
const server = createServer(async (req, res) => {
  if (req.url === '/api/rpc') {
    let body = ''
    for await (const chunk of req) body += chunk
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(await dispatch(JSON.parse(body))))
    return
  }
  const file = req.url === '/' ? 'index.html' : req.url.slice(1)
  try { const body = readFileSync(new URL(file, dist)); res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }); res.end(body) }
  catch { res.writeHead(404); res.end() }
})
await new Promise(done => server.listen(0, '127.0.0.1', done))
const origin = `http://127.0.0.1:${server.address().port}`
const profile = mkdtempSync(path.join(tmpdir(), 'older-chrome-'))
const browser = spawn(chrome, ['--headless', '--no-sandbox', '--disable-gpu', '--host-resolver-rules=MAP translate.googleapis.com ~NOTFOUND, MAP query.wikidata.org ~NOTFOUND, MAP images.metahub.space ~NOTFOUND', '--disable-audio-output', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1920,1080', '--hide-scrollbars', '--lang=en-US', 'about:blank'])
let failed
try {
  let log = ''
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Chrome did not start: ' + log)), 30000)
    browser.stderr.on('data', data => { log += data; const match = log.match(/ws:\/\/[^:]+:(\d+)/); if (match) { clearTimeout(timer); resolve(match[1]) } })
    browser.on('exit', code => reject(new Error(`Chrome stopped (${code}): ${log}`)))
    browser.on('error', reject)
  })
  console.log((await (await fetch(`http://127.0.0.1:${port}/json/version`)).json()).Browser)
  const target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(item => item.type === 'page')
  const socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject })
  let id = 0
  const waiting = new Map(), errors = []
  socket.onmessage = event => {
    const message = JSON.parse(event.data)
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text)
    if (message.method === 'Debugger.paused') console.error('Chrome was busy in:\n' + message.params.callFrames.slice(0, 12).map(frame => `  ${frame.functionName || '(anonymous)'} ${frame.url}:${frame.location.lineNumber + 1}:${frame.location.columnNumber}`).join('\n'))
    if (waiting.has(message.id)) { waiting.get(message.id)(message); waiting.delete(message.id) }
  }
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      // Says what the page was doing instead of answering.
      socket.send(JSON.stringify({ id: ++id, method: 'Debugger.pause' }))
      setTimeout(() => reject(new Error(`No answer to ${method} ${JSON.stringify(params).slice(0, 200)}`)), 3000)
    }, 20000)
    waiting.set(++id, message => { clearTimeout(timer); if (message.error) reject(new Error(method + ': ' + message.error.message)); else resolve(message.result) })
    socket.send(JSON.stringify({ id, method, params }))
  })
  const run = async expression => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text)
    return result.value
  }
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
  const until = async (expression, what = expression) => { for (let tries = 0; tries < 80; tries++) { if (await run(`!!(${expression})`)) return; await sleep(100) } throw new Error('Waited in vain for: ' + what + '\n' + errors.join('\n')) }
  const codes = { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Enter: 13, Escape: 27 }
  const press = async key => { for (const type of ['rawKeyDown', ...(key === 'Enter' ? ['char'] : []), 'keyUp']) await send('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: codes[key], ...(key === 'Enter' ? { text: '\r' } : {}) }); await sleep(250) }
  const click = selector => run(`document.querySelector(${JSON.stringify(selector)}).click()`)
  const focused = () => run("(document.activeElement.dataset.navId || document.activeElement.className || document.activeElement.tagName)")
  const box = selector => run(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height, right: r.right, bottom: r.bottom } })()`)
  const near = (value, wanted, slack, what) => assert.ok(Math.abs(value - wanted) <= slack, `${what}: ${value}, expected about ${wanted}`)
  const gapBetween = async (first, second, side, what) => { const a = await box(first), b = await box(second); const gap = side === 'x' ? b.x - a.right : b.y - a.bottom; assert.ok(gap >= 4 && gap < 60, `${what}: ${gap}`) }
  let shot = 0
  const picture = async name => { if (shots) writeFileSync(path.join(shots, `${++shot}-${name}.png`), Buffer.from((await send('Page.captureScreenshot')).data, 'base64')) }
  await send('Runtime.enable'); await send('Debugger.enable'); await send('Page.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false })
  // Headless Chrome may treat its page as being in the background.
  await send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {})
  await send('Page.navigate', { url: origin + '/' })
  await until("document.querySelector('.poster-card')", 'Home')
  await run("localStorage.setItem('rezka.language', 'en'); localStorage.setItem('rezka.preferences', JSON.stringify({ translate: false }))"); await send('Page.reload')
  await sleep(500); await until("document.querySelector('.poster-card')", 'Home'); await sleep(500)

  near(await run('parseFloat(getComputedStyle(document.documentElement).fontSize)'), 24, .1, 'Font size')
  const poster = await box('.poster-card .poster-image')
  near(poster.height / poster.width, 1.5, .02, 'Poster shape')
  const seeAll = await box('.see-all-tile')
  near(seeAll.height / seeAll.width, 1.5, .02, 'Shape of the See all tile')
  assert.ok(await run("(() => { const button = document.querySelector('[data-nav-id=nav-home]'), label = button.querySelector('.nav-text'); return label.getBoundingClientRect().left - button.querySelector('svg').getBoundingClientRect().right })()") > 8, 'Space between a menu icon and its name')
  await run("document.querySelector('.poster-card').focus()"); await sleep(400)
  assert.equal(await run("getComputedStyle(document.querySelector('.poster-card'), '::before').opacity"), '1', 'A focused poster shows its ring')
  await picture('home')

  const start = await focused()
  await press('ArrowRight'); assert.notEqual(await focused(), start, 'The remote moves between posters')
  await press('ArrowLeft'); assert.equal(await focused(), start)

  await run("[...document.querySelectorAll('.poster-card')].find(card => /-100$/.test(card.dataset.navId)).click()")
  await until("document.querySelector('.title-detail')", 'a series page'); await sleep(500)
  const art = await box('.detail-artwork')
  near(art.height / art.width, 1.5, .02, 'Artwork shape')
  await gapBetween('.detail-artwork', '.detail-info', 'x', 'Space next to the artwork')
  await gapBetween('[data-nav-id=detail-play]', '[data-nav-id=detail-trailer]', 'x', 'Space between the buttons')
  await gapBetween('.detail-actions', '.detail-selectors', 'y', 'Space under the buttons')
  const photo = await box('.person-card .poster-image')
  near(photo.height / photo.width, 1.5, .02, 'Photo shape')
  await run("document.querySelector('[data-nav-id=detail-play]').focus()")
  await press('ArrowDown'); assert.match(await focused(), /tv-select-trigger/, 'Down from Watch reaches the voiceover')
  await picture('details')
  await press('Enter'); await until("document.querySelector('.tv-select-dialog')", 'the voiceover list'); await press('Escape')
  await until("!document.querySelector('.tv-select-dialog')", 'the voiceover list to close')
  await click('[data-nav-id=detail-comments]'); await until("document.querySelectorAll('.comment').length === 3", 'comments')
  await run("document.querySelectorAll('.comment')[1].focus()"); await press('Enter'); assert.match(await run("document.querySelectorAll('.comment')[1].innerText"), /секретный финал/, 'A spoiler opens')
  await picture('comments')

  await click('[data-nav-id=detail-play]'); await until("document.querySelector('.player')", 'the player'); await sleep(800)
  await picture('player')
  near((await box('.playback-actions .tv-settings-trigger')).right, 1860, 1, 'The last player button ends at the edge of the timeline')
  const buttons = await run(`(() => { const middle = box => [box.left + box.width / 2, box.top + box.height / 2]; return [...document.querySelectorAll('.control-row button')].map(button => { const [x, y] = middle(button.getBoundingClientRect()), [iconX, iconY] = middle(button.querySelector('svg').getBoundingClientRect()); return { name: button.getAttribute('aria-label'), x, y, offX: iconX - x, offY: iconY - y } }) })()`)
  assert.ok(buttons.length >= 5, 'The player has its buttons')
  for (const { name, y, offX, offY } of buttons) {
    near(offX, 0, 1, `${name}: the icon beside the middle of its circle`); near(offY, 0, 1, `${name}: the icon above or below the middle of its circle`)
    near(y, buttons[0].y, 1, `${name}: the button in line with the others`)
  }
  const right = buttons.slice(-4)
  for (let index = 1; index < right.length; index++) near(right[index].x - right[index - 1].x, 72, 1, `${right[index].name}: the distance to the button before it`)
  for (let tries = 0; tries < 3 && await run("!!document.querySelector('.player')"); tries++) { await press('Escape'); await sleep(300) }
  await until("!document.querySelector('.player')", 'the player to close')
  // A closed player that still listened would take these keys.
  await run("document.querySelector('[data-nav-id=detail-play]').focus()"); await press('ArrowRight')
  assert.equal(await focused(), 'detail-trailer', 'After the player the arrows move the focus again')

  await click('[data-nav-id=nav-search]'); await until("document.querySelector('#search-query')", 'Search'); await sleep(300)
  await gapBetween('#search-query', '[data-nav-id=search-submit]', 'x', 'Space next to the search box')
  await run("(() => { const input = document.querySelector('#search-query'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'тест'); input.dispatchEvent(new Event('input', { bubbles: true })) })()")
  await until("document.querySelector('.search-suggestion')", 'suggestions'); await picture('search')
  await click('[data-nav-id=search-submit]'); await until("document.querySelector('.poster-grid .poster-card')", 'search results')

  await click('[data-nav-id=nav-films]'); await until("document.querySelector('.catalog-toolbar') && document.querySelector('.poster-grid .poster-card')", 'Films'); await sleep(300)
  await gapBetween('.catalog-toolbar > :first-child', '.catalog-toolbar > :nth-child(2)', 'x', 'Space between the filters')
  await picture('films')
  await click('[data-nav-id=nav-updates]'); await until("document.querySelector('.update-row:not(div)')", 'New episodes'); await picture('updates')
  await click('[data-nav-id=nav-settings]'); await until("document.querySelector('.settings-screen')", 'Settings'); await sleep(300)
  await gapBetween('.settings-group > :nth-child(2)', '.settings-group > :nth-child(3)', 'y', 'Space between the settings')
  await picture('settings')
  await click('[data-nav-id=nav-profile]'); await until("document.querySelector('.login-form')", 'the sign-in form'); await sleep(300)
  await gapBetween('.login-form > :first-child', '.login-form > :nth-child(2)', 'y', 'Space between the sign-in fields')
  await picture('profile')
  assert.deepEqual(errors, [], 'The app has no script errors')
  console.log('The app works in this Chrome.')
} catch (error) { failed = error }
browser.removeAllListeners('exit'); browser.kill('SIGKILL'); server.close()
await new Promise(resolve => setTimeout(resolve, 500))
try { rmSync(profile, { recursive: true, force: true, maxRetries: 5 }) } catch { /* A folder for temporary files. */ }
if (failed) console.error(failed)
process.exit(failed ? 1 : 0)
