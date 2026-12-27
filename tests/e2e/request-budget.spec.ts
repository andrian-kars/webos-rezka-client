import { expect, test as base, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { closePlayer } from './close-player'
import { chooseTvOption } from './tv-select'

// The real app and the real TV service against a fake site. Each action has the most requests it may cost.
// If a change needs a higher number, make sure the site really has to be asked before raising it.
const { createSite } = createRequire(import.meta.url)('../fixtures/site.cjs')

interface Tv {
  site: any
  /** Does the action, waits until the app stops asking, and checks what it asked for. */
  costs(name: string, most: number, action: () => Promise<unknown>, must?: string[]): Promise<void>
}
const test = base.extend<{ voice: string; idleMs: number; tv: Tv }>({
  voice: ['', { option: true }],
  /** How soon the TV stops the service after its last call. */
  idleMs: [1000, { option: true }],
  tv: async ({ page, voice, idleMs }, use) => {
    test.setTimeout(90000)
    const site = createSite({ idleMs })
    const video = readFileSync('.state/test-video.mp4')
    await page.route(url => url.hostname !== '127.0.0.1', route => {
      const url = new URL(route.request().url())
      if (url.pathname !== '/v.mp4') return route.abort()
      const [, from = '0', to = ''] = /bytes=(\d+)-(\d*)/.exec(route.request().headers().range || '') || []
      const start = Number(from), end = to ? Number(to) : video.length - 1
      return route.fulfill({ status: 206, headers: { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-range': `bytes ${start}-${end}/${video.length}` }, body: video.subarray(start, end + 1) })
    })
    await page.exposeFunction('askService', async (text: string) => JSON.stringify(await site.rpc(JSON.parse(text))))
    await page.addInitScript(([session, preferences]) => {
      const tv = window as any
      tv.PalmServiceBridge = class {
        onservicecallback = (_: string) => {}
        cancelled = false
        cancel() { this.cancelled = true }
        call(_uri: string, text: string) { tv.askService(text).then((reply: string) => { if (!this.cancelled) this.onservicecallback(reply) }) }
      }
      if (localStorage.getItem('rezka.service.session')) return
      localStorage.setItem('rezka.language', 'en')
      localStorage.setItem('rezka.service.session', session)
      localStorage.setItem('rezka.preferences', preferences)
    }, [site.session(), JSON.stringify({ translate: false, checkUpdates: false, translatorId: voice })])
    await use({
      site,
      async costs(name, most, action, must = []) {
        const from = site.requests.length
        await action()
        const until = Date.now() + 300
        await expect.poll(() => Date.now() - Math.max(until, site.requests.at(-1)?.at ?? 0), { timeout: 20000 }).toBeGreaterThan(1500)
        const asked: string[] = site.requests.slice(from).map((request: any) => request.what)
        expect.soft(asked.length, `${name}: at most ${most}, but the app sent ${asked.length}:\n${asked.join('\n')}\n`).toBeLessThanOrEqual(most)
        for (const what of must) expect.soft(asked.filter(one => one.startsWith(what)), `${name}: ${what}`).toHaveLength(1)
      },
    })
    site.close()
  },
})

const item = (page: Page, id: string) => page.locator(`[data-nav-id="${id}"]`).first()
const playing = (page: Page) => page.waitForFunction(() => (document.querySelector('video')?.readyState ?? 0) >= 2)
const watch = async (page: Page) => { await item(page, 'detail-play').click(); await playing(page) }
const finish = (page: Page) => page.locator('video').evaluate(async (video: HTMLVideoElement) => { video.currentTime = video.duration - .3; await video.play() })

test('watching an episode to the end and starting the next one stays within its requests', async ({ page, tv }) => {
  await tv.costs('open the app', 7, async () => { await page.goto('/'); await expect(item(page, 'continue-100')).toBeVisible() })
  await tv.costs('open a series', 1, () => item(page, 'continue-100').click())
  await tv.costs('press Watch', 1, () => watch(page), ['POST /ajax/get_cdn_series/'])
  await tv.costs('22 seconds of playback', 1, () => page.waitForTimeout(22000))
  await tv.costs('the episode ends', 4, async () => { await finish(page); await expect(page.locator('.next-start')).toBeVisible() }, ['POST /engine/ajax/schedule_watched.php'])
  await tv.costs('the next episode starts by itself', 3, async () => {
    await expect(page.locator('.player-heading')).toContainText('Episode 2', { timeout: 20000 })
    await playing(page); await page.waitForTimeout(11000)
  }, ['POST /ajax/get_cdn_series/'])
  await tv.costs('close the player', 0, () => closePlayer(page))
  await tv.costs('go back to Home', 1, async () => { await page.keyboard.press('Escape'); await expect(item(page, 'continue-100')).toBeVisible() })
  expect(tv.site.starts).toBeGreaterThan(2)
})

test.describe('with a voiceover that is not the default of the site', () => {
  test.use({ voice: '2' })
  test('looking at episodes asks for no video until Watch', async ({ page, tv }) => {
    await page.goto('/')
    await tv.costs('open the app', 7, () => expect(item(page, 'new-200')).toBeVisible())
    await tv.costs('open a series', 2, async () => { await item(page, 'new-200').click(); await expect(item(page, 'episode-1-3')).toBeVisible() })
    await tv.costs('look at episodes 2 and 3', 0, async () => { await item(page, 'episode-1-2').click(); await page.waitForTimeout(900); await item(page, 'episode-1-3').click() })
    await tv.costs('press Watch', 1, () => watch(page), ['POST /ajax/get_cdn_series/'])
    await tv.costs('close the player', 3, () => closePlayer(page))
    await tv.costs('go back to Home', 1, () => page.keyboard.press('Escape'))
    await tv.costs('open another series and go back', 2, async () => { await item(page, 'new-201').click(); await expect(item(page, 'episode-1-3')).toBeVisible(); await page.keyboard.press('Escape') })
    await tv.costs('leave the app and return to it', 0, () => page.evaluate(() => {
      for (const hidden of [true, false]) { Object.defineProperty(document, 'hidden', { configurable: true, value: hidden }); document.dispatchEvent(new Event('visibilitychange')) }
    }))
  })
})

test.describe('a series with a Ukrainian voiceover', () => {
  test.use({ idleMs: 30000 })
  test('asks for its own list of episodes once', async ({ page, tv }) => {
    await tv.costs('open the app', 7, async () => { await page.goto('/'); await expect(item(page, 'new-220')).toBeVisible() })
    await tv.costs('open a series', 2, async () => { await item(page, 'new-220').click(); await expect(item(page, 'detail-play')).toBeEnabled() })
    await expect(page.getByRole('combobox', { name: 'Voiceover', exact: true })).toHaveAttribute('data-value', '358')
    await tv.costs('press Watch', 1, () => watch(page), ['POST /ajax/get_cdn_series/'])
    await tv.costs('close the player', 3, () => closePlayer(page))
    await tv.costs('go back to Home and open it again', 1, async () => { await page.keyboard.press('Escape'); await item(page, 'new-220').click(); await expect(item(page, 'detail-play')).toBeEnabled() })
  })
})

test('the IMDb list costs nothing, and a film from it one search more than another title', async ({ page, tv }) => {
  const films = Array.from({ length: 120 }, (_, index) => ({ imdbId: `tt${1000000 + index}`, titulo: `Film ${index + 1}`, ano: 1950, notaImdb: 9 }))
  await page.route('https://raw.githubusercontent.com/**', route => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(films) }))
  await tv.costs('open the app', 7, async () => { await page.goto('/'); await expect(item(page, 'all-popular')).toBeAttached() })
  await tv.costs('open Popular', 1, () => item(page, 'all-popular').click())
  await tv.costs('sort by IMDb and go through the list', 0, async () => {
    await chooseTvOption(page, page.getByRole('combobox', { name: 'Sort by', exact: true }), 'imdb')
    await expect(item(page, 'catalog-tt1000000')).toBeVisible()
    await expect.poll(async () => { await page.keyboard.press('ArrowDown'); return page.locator('.poster-grid .poster-card').count() }, { intervals: [100], timeout: 15000 }).toBe(120)
  })
  const open = async () => { await item(page, 'catalog-tt1000000').click(); await expect(item(page, 'detail-play')).toBeVisible() }
  await tv.costs('open a film', 2, open, ['POST /engine/ajax/search.php'])
  await tv.costs('open it again', 1, async () => { await page.keyboard.press('Escape'); await open() })
})

// The service reuses a page it loaded moments ago, but only until the TV stops it.
for (const stays of [true, false]) {
  test.describe(() => {
    test.use({ idleMs: stays ? 30000 : 1000 })
    test(`going around the menu does not load again what the app already has while the service ${stays ? 'stays up' : 'keeps stopping'}`, async ({ page, tv }) => {
      const open = (id: string) => () => item(page, id).click()
      await tv.costs('open the app', 7, async () => { await page.goto('/'); await expect(item(page, 'new-200')).toBeVisible() })
      await tv.costs('close the app and open it again', stays ? 2 : 3, async () => { await page.reload(); await expect(item(page, 'new-200')).toBeVisible() })
      await tv.costs('Films', 1, open('nav-films'), ['GET /films/'])
      await tv.costs('Bookmarks', stays ? 0 : 1, open('nav-bookmarks'))
      await tv.costs('New episodes', stays ? 4 : 6, open('nav-updates'))
      await tv.costs('type 6 letters in Search', 1, async () => { await open('nav-search')(); await item(page, 'search-input').pressSequentially('titles', { delay: 350 }) })
      await tv.costs('press Find', 1, open('search-submit'))
      await tv.costs('Collections', 1, open('nav-collections'))
      await tv.costs('Profile', 0, open('nav-profile'))
      await tv.costs('Settings', 0, open('nav-settings'))
      await tv.costs('Home', 0, open('nav-home'))
      await tv.costs('open a series', 1, open('new-200'))
      await tv.costs('open its bookmark dialog', 0, open('detail-bookmark'))
      await tv.costs('add the bookmark', 4, () => page.getByRole('button', { name: 'Add', exact: true }).click(), ['POST /ajax/favorites/'])
    })
  })
}

test('after the site refuses access the app sends nothing until the viewer asks', async ({ page, tv }) => {
  await tv.costs('open the app', 7, async () => { await page.goto('/'); await expect(item(page, 'continue-100')).toBeVisible() })
  await item(page, 'continue-100').click(); await watch(page)
  tv.site.block()
  await tv.costs('12 seconds of playback', 1, () => page.waitForTimeout(12000))
  expect(tv.site.requests.at(-1).refused).toBe(true)
  await tv.costs('the episode ends', 0, async () => { await finish(page); await page.waitForTimeout(8000) })
  await tv.costs('close the player, then Home, Films, Bookmarks and New episodes', 0, async () => {
    await closePlayer(page); await page.keyboard.press('Escape')
    for (const id of ['nav-films', 'nav-bookmarks', 'nav-updates']) { await item(page, id).click(); await page.waitForTimeout(500) }
  })
  const signOut = page.locator('[data-nav-id="boot-logout"]')
  await tv.costs('open the app again', 1, async () => { await page.reload(); await expect(signOut).toBeVisible() })
  await tv.costs('try again', 1, () => page.locator('.boot-screen .primary').click())
})

test('a refusal while Home is loading drops the requests still waiting', async ({ page, tv }) => {
  await page.goto('/')
  await expect.poll(() => tv.site.requests.length, { intervals: [20] }).toBeGreaterThanOrEqual(3)
  tv.site.block()
  await tv.costs('the rest of Home', 1, () => page.waitForTimeout(6000))
  expect(tv.site.requests.filter((request: any) => request.refused).length).toBeLessThanOrEqual(1)
})
