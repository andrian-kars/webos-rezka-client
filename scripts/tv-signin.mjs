// Signs in to HDRezka on the TV from this computer's keyboard:  npm run tv:signin [DEVICE]
// The password goes only to the app on the TV. It is not saved, printed or put on a command line.
import { execFileSync, spawn } from 'node:child_process'

const APP = 'io.github.andriankars.rezkaclient'
const device = process.argv[2] || 'tv'
const windows = process.platform === 'win32'
if (!/^[\w.-]+$/.test(device)) { console.log('Usage: npm run tv:signin [DEVICE]'); process.exit(1) }
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
let inspector
function stop(code, text) {
  if (text) console.log(text)
  if (inspector?.pid) try { windows ? execFileSync('taskkill', ['/pid', String(inspector.pid), '/T', '/F'], { stdio: 'ignore' }) : process.kill(-inspector.pid) } catch { /* Already closed. */ }
  process.exit(code)
}
process.on('SIGINT', () => stop(1))

/** Reads one line from the keyboard; a secret shows as stars. */
const ask = (question, secret) => new Promise(resolve => {
  const input = process.stdin
  let value = ''
  process.stdout.write(question); input.setRawMode(true); input.setEncoding('utf8'); input.resume()
  const onData = chunk => {
    for (const ch of chunk) {
      if (ch === '\u0003') { input.setRawMode(false); console.log(''); stop(1, 'Stopped.') }
      if (ch === '\r' || ch === '\n') { input.off('data', onData); input.setRawMode(false); input.pause(); console.log(''); resolve(value); return }
      if (ch === '\b' || ch === '\u007f') { if (value) { value = value.slice(0, -1); process.stdout.write('\b \b') } }
      else if (ch >= ' ') { value += ch; process.stdout.write(secret ? '*' : ch) }
    }
  }
  input.on('data', onData)
})

async function connect() {
  console.log('Opening the app on the TV...')
  try { execFileSync(`ares-launch -d ${device} ${APP}`, { shell: true, stdio: 'pipe' }) }
  catch (error) { stop(1, `Could not open the app. Is the TV on, with Developer Mode and Key Server enabled?\n${error.stderr || error.message}`) }
  inspector = spawn(`ares-inspect -d ${device} --app ${APP}`, { shell: true, detached: !windows, stdio: ['ignore', 'pipe', 'pipe'] })
  const port = await new Promise(resolve => {
    let text = ''
    const read = chunk => { text += chunk; const found = /localhost:(\d+)/.exec(text); if (found) resolve(found[1]) }
    inspector.stdout.on('data', read); inspector.stderr.on('data', read)
    inspector.on('exit', () => resolve('')); setTimeout(() => resolve(''), 30000)
  })
  if (!port) stop(1, 'Could not connect to the app on the TV.')
  const page = (await (await fetch(`http://localhost:${port}/json`)).json()).find(item => item.type === 'page' && item.url.includes(APP))
  if (!page) stop(1, 'The app is not open on the TV.')
  const socket = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = () => reject(new Error('The connection to the TV failed.')) })
  let id = 0
  const waiting = new Map()
  socket.onmessage = event => { const reply = JSON.parse(event.data); waiting.get(reply.id)?.(reply); waiting.delete(reply.id) }
  /** Runs code in the app. Errors are reported without the code, which may hold the password. */
  return expression => new Promise((resolve, reject) => {
    const number = ++id, timer = setTimeout(() => reject(new Error('The TV did not answer.')), 20000)
    waiting.set(number, reply => {
      clearTimeout(timer)
      if (reply.error || reply.result.exceptionDetails) reject(new Error('The app on the TV could not do that.'))
      else resolve(reply.result.result.value)
    })
    socket.send(JSON.stringify({ id: number, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }))
  })
}

if (!process.stdin.isTTY) stop(1, 'Run this in a terminal window: npm run tv:signin')
if (typeof WebSocket === 'undefined') stop(1, 'This needs Node.js 22 or newer.')
try {
  const run = await connect()
  const has = selector => run(`!!document.querySelector(${JSON.stringify(selector)})`)
  for (let n = 0; n < 20 && !await has('.login-form'); n++) {
    if (await has('.profile-logout')) stop(0, 'Already signed in. To change the account, sign out on the TV first.')
    if (n % 4 === 0) await run(`document.querySelector('[data-nav-id="nav-profile"]')?.click()`)
    await sleep(1000)
  }
  if (!await has('.login-form')) stop(1, 'The sign-in form did not open. Close any film or message on the TV and try again.')
  const mirror = await run(`(() => { try { return JSON.parse(localStorage.getItem('rezka.service.session')).mirror } catch { return '' } })()`)
  console.log(`Signing in to ${mirror || 'HDRezka'}. Press Ctrl+C to stop.`)
  const email = (await ask('Email or username: ', false)).trim()
  const password = await ask('Password (shows as stars): ', true)
  if (!email || !password) stop(1, 'Nothing entered, stopped.')
  const fill = (selector, value) => run(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await fill('.login-form input:not([type=password])', email)
  await fill('.login-form input[type=password]', password)
  await sleep(300)
  // Submitted once: repeated attempts could get the account blocked.
  await run(`document.querySelector('.login-form').requestSubmit()`)
  console.log('Waiting for the site...')
  for (let n = 0; n < 60; n++) {
    await sleep(1000)
    if (!await has('.login-form')) stop(0, 'Signed in.')
    const problem = await run(`document.querySelector('.login-panel .error-box')?.innerText || ''`)
    if (problem) stop(1, `Not signed in: ${problem}`)
  }
  stop(1, 'No answer from the site. Look at the TV.')
} catch (error) { stop(1, error.message) }
