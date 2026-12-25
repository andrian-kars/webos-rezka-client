import { expect, test, type Page } from '@playwright/test'
import { closePlayer } from './close-player'

const backend = 'http://127.0.0.1:5174'
const media = <T>(page: Page, read: (video: HTMLVideoElement) => T) => page.locator('video').evaluate(read as (element: SVGElement | HTMLElement) => T)
const overlay = (page: Page) => page.locator('.player-overlay')
const offer = (page: Page) => page.locator('.next-offer')
const slider = (page: Page) => page.getByRole('slider', { name: 'Video position' })
const state = async (page: Page) => (await page.request.get(backend + '/api/test/state')).json()
let methods: string[] = []

async function login(page: Page) {
  await page.goto('/')
  await page.locator('[data-nav-id="nav-profile"]').click()
  await page.getByLabel('Username or email').fill('demo@example.test')
  await page.getByLabel('Password', { exact: true }).fill('demo-only')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Sign out of your account', exact: true })).toBeVisible()
  await page.locator('[data-nav-id="nav-home"]').click()
}
async function watch(page: Page) {
  await page.locator('[data-nav-id="continue-100"]').click()
  await page.locator('[data-nav-id="detail-play"]').click()
  await started(page)
}
async function started(page: Page) {
  await expect.poll(() => media(page, video => video.readyState >= 2 && !video.paused)).toBe(true)
  await expect(slider(page)).toBeFocused()
}
async function pauseAt(page: Page, time: number) {
  await media(page, video => video.pause())
  await page.locator('video').evaluate((video, time) => { (video as HTMLVideoElement).currentTime = time }, time)
  await expect(slider(page)).toHaveValue(String(time))
}
const leaveForAnotherApp = (page: Page) => page.evaluate(() => {
  Object.defineProperty(document, 'hidden', { configurable: true, value: true })
  document.dispatchEvent(new Event('visibilitychange'))
})

test.beforeEach(async ({ page, request }) => {
  await request.post(backend + '/api/test/reset')
  methods = []
  page.on('request', sent => { if (sent.url().endsWith('/api/rpc')) methods.push(sent.postDataJSON().method) })
})

test('the bar goes away once, with its focus, and the webOS pointer keys do not bring it back', async ({ page }) => {
  await login(page); await watch(page)
  await expect(overlay(page)).toHaveClass(/controls-hidden/, { timeout: 7000 })
  await expect(page.locator('.player-stage')).toBeFocused()
  for (const keyCode of [1537, 1536]) await page.evaluate(keyCode => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { keyCode, bubbles: true, cancelable: true } as KeyboardEventInit)), keyCode)
  await page.waitForTimeout(200)
  await expect(overlay(page)).toHaveClass(/controls-hidden/)
  await page.keyboard.press('ArrowDown')
  await expect(slider(page)).toBeFocused()
})

test('one Back clears the bar, moving the pointer never brings it up, and a click does', async ({ page }) => {
  await login(page); await watch(page)
  await page.mouse.move(600, 400)
  await page.keyboard.press('Escape')
  await expect(overlay(page)).toHaveClass(/controls-hidden/)
  await expect(page.locator('.player-back-hint')).toHaveCount(0)
  await page.mouse.move(640, 420)
  await expect(overlay(page)).toHaveClass(/controls-hidden/)
  await page.waitForTimeout(900)
  for (const [x, y] of [[601, 401], [700, 450], [960, 1060], [100, 20]]) await page.mouse.move(x!, y!, { steps: 5 })
  await page.waitForTimeout(200)
  await expect(overlay(page)).toHaveClass(/controls-hidden/)
  await page.mouse.click(700, 450)
  await expect(overlay(page)).not.toHaveClass(/controls-hidden/)
})

test('the timeline previews the place under the pointer and the place the arrows reach, for one request', async ({ page }) => {
  await login(page); await watch(page); await pauseAt(page, 30)
  expect(methods).not.toContain('thumbnails')
  const preview = page.locator('.timeline-preview'), picture = preview.locator('.timeline-frame > div')
  const box = (await slider(page).boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await expect(preview).toContainText(/01:00|00:59/)
  await page.mouse.move(box.x + 7 + (box.width - 14) * 62 / 120, box.y + box.height / 2)
  await expect(preview).toHaveText(/01:0[12]/)
  // The frame from 60 seconds is the 13th: third column of the third row.
  await expect(picture).toHaveCSS('background-position', '-320px -180px')
  await expect(slider(page)).toHaveValue('30')
  if (process.env.CAPTURE_PLAYER) await page.screenshot({ path: 'artifacts/design/player-fixture-preview.png' })
  for (const x of [box.x + 1, box.x + box.width - 1]) {
    await page.mouse.move(x, box.y + box.height / 2)
    const shown = (await preview.boundingBox())!
    expect(shown.x).toBeGreaterThanOrEqual(0); expect(shown.x + shown.width).toBeLessThanOrEqual(1920)
  }
  await page.mouse.move(600, 300)
  await expect(preview).toHaveCount(0)
  await slider(page).focus(); await page.keyboard.press('ArrowRight')
  await expect(preview).toHaveText('00:40')
  await expect(picture).toHaveCSS('background-position', '-480px -90px')
  await expect(preview).toHaveCount(0, { timeout: 3000 })
  expect(methods.filter(method => method === 'thumbnails')).toHaveLength(1)
})

test('watching goes on from the saved place without a question, and can start over', async ({ page }) => {
  await login(page); await watch(page)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await media(page, video => video.currentTime)).toBeGreaterThanOrEqual(25)
  await page.getByRole('button', { name: 'From the beginning', exact: true }).click()
  await expect.poll(() => media(page, video => video.currentTime)).toBeLessThan(5)
  await expect(page.getByRole('button', { name: 'From the beginning', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeFocused()
})

test('in the credits the bar brings a focused next episode button, which goes away with the bar', async ({ page }) => {
  await login(page); await watch(page); await pauseAt(page, 100)
  await expect(offer(page)).toHaveCount(0)
  await pauseAt(page, 115)
  await expect(offer(page)).toBeFocused()
  if (process.env.CAPTURE_PLAYER) await page.screenshot({ path: 'artifacts/design/player-fixture-next.png' })
  await page.keyboard.press('Escape')
  await expect(overlay(page)).toHaveClass(/controls-hidden/); await expect(overlay(page)).toHaveCSS('opacity', '0')
  // OK brings the bar back with the button in focus. It does not start or stop the video.
  await page.keyboard.press('Enter')
  await expect(offer(page)).toBeFocused()
  expect(await media(page, video => video.paused)).toBe(true)
  await page.keyboard.press('ArrowDown'); await expect(slider(page)).toBeFocused()
  await page.keyboard.press('ArrowUp'); await expect(offer(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('.player-heading')).toContainText('Episode 2')
  await started(page)
  expect(await media(page, video => video.currentTime)).toBeLessThan(10)
  await expect(offer(page)).toHaveCount(0)
  await expect.poll(async () => (await state(page)).watched).toEqual({ '100:1:1': true })
})

test('seeking back from the credits keeps working while the next episode button has the focus', async ({ page }) => {
  await login(page); await watch(page); await pauseAt(page, 115)
  await expect(offer(page)).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect(slider(page)).toBeFocused(); await expect(slider(page)).toHaveValue('105')
  await expect(offer(page)).toHaveCount(0)
})

test('when the episode ends OK starts the next one', async ({ page }) => {
  await login(page); await watch(page)
  await media(page, video => { video.currentTime = video.duration - .3 })
  await expect(page.locator('.next-countdown')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Watch now', exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('.player-heading')).toContainText('Episode 2')
})

test('an episode left in its credits gives way to the next one, on its page and from Continue watching', async ({ page }) => {
  await login(page); await watch(page); await pauseAt(page, 115)
  await closePlayer(page)
  await expect(page.locator('[data-nav-id="detail-play"]')).toContainText('episode 2')
  await expect(page.locator('[data-nav-id="episode-1-1"]')).toContainText('Watched')
  await page.goto('/')
  await page.locator('[data-nav-id="continue-100"]').click()
  await expect(page.locator('[data-nav-id="detail-play"]')).toContainText('episode 2')
  await page.locator('[data-nav-id="detail-play"]').click()
  await started(page)
  expect(await media(page, video => video.currentTime)).toBeLessThan(10)
  await pauseAt(page, 60); await closePlayer(page)
  await expect(page.locator('[data-nav-id="detail-play"]')).toContainText('episode 2')
})

for (const guest of [false, true]) test(`a video that the TV closed behind another app opens again where it was, ${guest ? 'for a guest' : 'signed in'}`, async ({ page }) => {
  if (guest) await page.goto('/'); else await login(page)
  await page.locator('[data-nav-id="new-100"]').click()
  await page.locator('[data-nav-id="episode-1-2"]').click()
  await page.locator('[data-nav-id="detail-play"]').click()
  await started(page); await media(page, video => { video.currentTime = 48 })
  await expect.poll(async () => Number(await slider(page).inputValue())).toBeGreaterThanOrEqual(48)
  await leaveForAnotherApp(page)
  methods = []
  await page.goto('/')
  await expect(page.locator('.player-heading')).toContainText('Episode 2')
  await started(page)
  expect(await media(page, video => video.currentTime)).toBeGreaterThanOrEqual(48)
  // It goes straight there, without loading Home first.
  expect(methods.filter(method => method !== 'saveProgress').slice(0, 3)).toEqual(['status', 'details', 'streams'])
  expect(methods).not.toContain('catalog')
  await closePlayer(page)
  await expect(page.locator('[data-nav-id="detail-play"]')).toContainText('episode 2')
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-nav-id="new-100"]')).toBeVisible()
  await page.goto('/')
  await expect(page.locator('[data-nav-id="new-100"]')).toBeVisible()
  await expect(page.locator('video')).toHaveCount(0)
})
