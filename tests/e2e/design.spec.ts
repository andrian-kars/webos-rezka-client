import { expect, test, type Page } from '@playwright/test'
import { chooseTvOption } from './tv-select'

const backend = 'http://127.0.0.1:5174'
test.beforeEach(async ({ request }) => { await request.post(backend + '/api/test/reset') })
const reply = (result: unknown) => ({ json: { returnValue: true, result } })
const film = (id: number, extra: Record<string, unknown> = {}) => ({ id: String(id), title: `Film ${id}`, url: `https://hdrezka-home.tv/films/drama/${id}-x.html`, type: 'movie', ...extra })
const poster = (id: number) => `http://127.0.0.1:5173/test-poster/${id}.svg`
/** Serves the given films in the Films catalog, and simple posters for them. */
async function catalog(page: Page, items: unknown[]) {
  await page.route('**/test-poster/**', route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="30" height="45"><rect width="30" height="45" fill="#c0392b"/></svg>' }))
  await page.route('**/api/rpc', async route => {
    const { method, params } = route.request().postDataJSON()
    if (method === 'catalog' && params.category === 'films') return route.fulfill(reply({ page: 1, hasMore: false, items }))
    return route.fallback()
  })
}
const width = (page: Page) => page.locator('.sidebar').evaluate(element => element.getBoundingClientRect().width)

test('the menu shows only icons while you browse and opens over the page when it has the focus', async ({ page }) => {
  await page.goto('/')
  await page.locator('[data-nav-id="new-100"]').focus()
  await expect.poll(() => width(page)).toBeLessThan(140)
  const content = await page.locator('.content-area').boundingBox()
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('.sidebar button:focus')).toHaveCount(1)
  await expect.poll(() => width(page)).toBeGreaterThan(300)
  // The page does not move under the open menu.
  expect(await page.locator('.content-area').boundingBox()).toEqual(content)
  await expect(page.locator('.sidebar .nav-text').first()).toHaveCSS('opacity', '1')
  // Right goes back to the poster you came from.
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('[data-nav-id="new-100"]')).toBeFocused()
  await expect.poll(() => width(page)).toBeLessThan(140)
  // A click with the pointer folds it, though the pointer still rests on it.
  await page.locator('[data-nav-id="nav-films"]').hover()
  await expect.poll(() => width(page)).toBeGreaterThan(300)
  await page.locator('[data-nav-id="nav-films"]').click()
  await page.locator('.content-area .tv-select-trigger').first().focus()
  await expect.poll(() => width(page)).toBeLessThan(140)
  await page.mouse.move(1500, 600); await page.locator('[data-nav-id="nav-series"]').hover()
  await expect.poll(() => width(page)).toBeGreaterThan(300)
})

test('the backdrop follows the poster in focus and can be turned off', async ({ page }) => {
  await catalog(page, [film(1, { poster: poster(1) }), film(2)])
  await page.goto('/'); await page.locator('[data-nav-id="nav-films"]').click()
  const layer = page.locator('.ambient-layer.shown img')
  await expect(layer).toHaveCount(0)
  await page.locator('[data-nav-id="catalog-1"]').focus()
  await expect(layer).toHaveAttribute('src', poster(1))
  // A title without a poster lets the glow fade away.
  await page.locator('[data-nav-id="catalog-2"]').focus()
  await expect(layer).toHaveCount(0)
  await page.locator('[data-nav-id="nav-settings"]').click()
  await chooseTvOption(page, page.locator('.settings-screen').getByRole('combobox', { name: 'Backdrop from posters', exact: true }), 0)
  await page.locator('[data-nav-id="nav-films"]').click()
  await page.locator('[data-nav-id="catalog-1"]').focus()
  await page.waitForTimeout(600)
  await expect(layer).toHaveCount(0)
})

test('posters: the one in focus comes forward, ratings that come with the list are coloured, and a title without a poster is shown on its card', async ({ page }) => {
  const asked: string[] = []
  page.on('request', request => { if (request.url().endsWith('/api/rpc')) asked.push(request.postDataJSON().method) })
  await catalog(page, [film(1, { poster: poster(1), meta: '2019, США, Драмы', rating: '8.4' }), film(2, { title: 'A title without any poster', meta: '2004, Франция', rating: '6.1' }), film(3, { rating: '4.2' }), film(4)])
  await page.goto('/'); await page.locator('[data-nav-id="nav-films"]').click()
  const card = (id: number) => page.locator(`[data-nav-id="catalog-${id}"]`)
  await expect(card(1).locator('.rating')).toHaveClass(/high/)
  await expect(card(2).locator('.rating')).toHaveText('6.1')
  await expect(card(2).locator('.rating')).not.toHaveClass(/high|low/)
  await expect(card(3).locator('.rating')).toHaveClass(/low/)
  // A title that came without a rating gets none, and the site is not asked for it.
  await expect(card(4)).toBeVisible()
  await page.waitForTimeout(1500)
  await expect(card(4).locator('.rating')).toHaveCount(0)
  expect(asked).not.toContain('rating')
  await expect(card(2).locator('.poster-fallback')).toHaveText(/A title without any poster\s*2004/)
  await expect(card(1).locator('img')).toHaveClass(/loaded/)
  await card(1).focus()
  await expect.poll(() => card(1).locator('.poster-image').evaluate(element => getComputedStyle(element).transform)).not.toBe('none')
  await card(2).focus()
  await expect.poll(() => card(1).locator('.poster-image').evaluate(element => getComputedStyle(element).transform)).toBe('none')
})

test('a title too long for its card scrolls while the card has the focus', async ({ page }) => {
  await catalog(page, [film(1, { title: 'A very long title of a film that never fits on a single poster card' }), film(2)])
  await page.goto('/'); await page.locator('[data-nav-id="nav-films"]').click()
  const running = () => page.evaluate(() => document.getAnimations().filter(animation => (animation as CSSAnimation & { effect: KeyframeEffect }).effect?.target?.closest?.('.poster-title')).length)
  await page.locator('[data-nav-id="catalog-2"]').focus()
  await page.waitForTimeout(1200)
  expect(await running()).toBe(0)
  await page.locator('[data-nav-id="catalog-1"]').focus()
  await expect.poll(running).toBe(1)
  await expect(page.locator('[data-nav-id="catalog-1"] .poster-title')).toHaveClass(/marquee/)
  await page.locator('[data-nav-id="catalog-2"]').focus()
  await expect.poll(running).toBe(0)
  await expect(page.locator('[data-nav-id="catalog-1"] .poster-title')).not.toHaveClass(/marquee/)
})

test('on Home the row in focus always comes to the same place', async ({ page }) => {
  await page.goto('/')
  await page.locator('[data-nav-id="new-100"]').focus()
  const top = () => page.evaluate(() => {
    const shelf = document.activeElement!.closest('.shelf')!, root = document.querySelector('.content-area')!
    return Math.round(shelf.getBoundingClientRect().top - root.getBoundingClientRect().top)
  })
  await page.keyboard.press('ArrowDown')
  await expect.poll(top).toBe(32)
  await page.keyboard.press('ArrowDown')
  await expect.poll(top).toBe(32)
  // Up stops at the row's See all, and then at the row above.
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp')
  await expect(page.locator('[data-nav-id^="popular-"]:focus')).toHaveCount(1)
  await expect.poll(top).toBe(32)
  // The first row brings the page back to its top.
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp')
  await expect(page.locator('[data-nav-id^="new-"]:focus')).toHaveCount(1)
  await expect.poll(() => page.locator('.content-area').evaluate(element => element.scrollTop)).toBe(0)
})

test('the player says when the video will end', async ({ page }) => {
  await page.route('**/api/rpc', async route => {
    if (route.request().postDataJSON().method === 'progress') await route.fulfill({ json: { returnValue: true, result: null } })
    else await route.fallback()
  })
  await page.goto('/')
  await page.locator('[data-nav-id="new-200"]').click()
  await page.locator('[data-nav-id="detail-play"]').click()
  await expect.poll(() => page.locator('video').evaluate(v => (v as HTMLVideoElement).readyState)).toBeGreaterThanOrEqual(2)
  const ends = page.locator('.player-ends')
  await expect(ends).toHaveText(/^Ends at \d\d:\d\d$/)
  const { left, expected } = await page.locator('video').evaluate(v => {
    const video = v as HTMLVideoElement, left = video.duration - video.currentTime
    return { left, expected: new Date(Date.now() + left * 1000).toLocaleTimeString('uk', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) }
  })
  expect(left).toBeGreaterThan(60)
  await expect(ends).toHaveText(`Ends at ${expected}`)
})
