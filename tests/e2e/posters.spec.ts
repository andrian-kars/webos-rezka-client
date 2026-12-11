import { expect, test, type Page } from '@playwright/test'
import { chooseTvOption } from './tv-select'

const backend = 'http://127.0.0.1:5174'
test.beforeEach(async ({ request }) => { await request.post(backend + '/api/test/reset') })
const film = (id: number) => ({ id: String(id), title: `Film ${id}`, url: `https://hdrezka-home.tv/films/drama/${id}-x.html`, type: 'movie' })
const reply = (result: unknown) => ({ json: { returnValue: true, result } })
const titles = (page: Page) => page.locator('.poster-grid .poster-title').allTextContents()
/** Serves films in the Films catalog, and ratings from the given table. */
async function catalog(page: Page, count: number, rating: (id: string) => unknown, asked: { id: string; imdb?: boolean }[] = []) {
  await page.route('**/api/rpc', async route => {
    const { method, params } = route.request().postDataJSON()
    if (method === 'catalog' && params.category) return route.fulfill(reply({ page: 1, hasMore: false, items: Array.from({ length: count }, (_, index) => film(index + 1)) }))
    if (method !== 'rating') return route.continue()
    asked.push(params)
    const value = rating(params.id)
    return route.fulfill(value ? reply(value) : { json: { returnValue: false, errorCode: 'HTTP_ERROR', errorText: 'The server returned HTTP 500.', retryable: true } })
  })
}

test('posters show the HDRezka rating, or IMDb’s when there is none, and remember it', async ({ page }) => {
  const asked: { id: string; imdb?: boolean }[] = []
  await catalog(page, 2, id => id === '1' ? { rezka: '8.2' } : { rezka: '', imdb: '7.1' }, asked)
  await page.goto('/'); await page.locator('[data-nav-id="nav-films"]').click()
  const badge = (id: number) => page.locator(`[data-nav-id="catalog-${id}"] .rating`)
  await expect(badge(1)).toHaveText('8.2')
  await expect(badge(2)).toHaveText('IMDb 7.1')
  expect(asked.filter(item => ['1', '2'].includes(item.id))).toEqual([{ id: '1', url: film(1).url }, { id: '2', url: film(2).url }])
  await page.waitForTimeout(3500)
  await page.reload(); await page.locator('[data-nav-id="nav-films"]').click()
  await expect(badge(2)).toHaveText('IMDb 7.1')
  await page.waitForTimeout(2500)
  expect(asked.filter(item => ['1', '2'].includes(item.id))).toHaveLength(2)

  await page.locator('[data-nav-id="nav-settings"]').click()
  await chooseTvOption(page, page.locator('.settings-screen').getByRole('combobox', { name: 'Ratings on posters', exact: true }), 0)
  await page.locator('[data-nav-id="nav-films"]').click()
  await expect(page.locator('[data-nav-id="catalog-1"]')).toBeVisible()
  await expect(page.locator('.rating')).toHaveCount(0)
})

test('ratings are asked for only for posters on the screen, and stop at the first error', async ({ page }) => {
  const asked: { id: string }[] = []
  await catalog(page, 60, () => undefined, asked)
  await page.goto('/'); await page.locator('[data-nav-id="nav-films"]').click()
  await expect(page.locator('.poster-grid .poster-card')).toHaveCount(60)
  await expect.poll(() => asked.length, { timeout: 5000 }).toBe(1)
  await page.waitForTimeout(3000)
  expect(asked).toHaveLength(1)
})

test('Best is put in the order of IMDb and shows its ratings', async ({ page }) => {
  const imdb: Record<string, string> = { 1: '6.5', 2: '9.1', 3: '', 4: '7.8' }
  await catalog(page, 4, id => ({ rezka: '5.0', imdb: imdb[id] }))
  await page.goto('/'); await page.locator('[data-nav-id="nav-films"]').click()
  await chooseTvOption(page, page.locator('.catalog-toolbar').getByRole('combobox', { name: 'Sort by', exact: true }), 'best')
  await page.locator('[data-nav-id="catalog-1"]').focus()
  await expect(page.locator('.content-area')).toContainText(/Sorting by IMDb rating: \d of 4/)
  await expect.poll(() => titles(page), { timeout: 10000 }).toEqual(['Film 2', 'Film 4', 'Film 1', 'Film 3'])
  await expect(page.locator('.content-area')).not.toContainText('Sorting by IMDb')
  await expect(page.locator('.poster-grid .rating')).toHaveText(['IMDb 9.1', 'IMDb 7.8', 'IMDb 6.5'])
  await expect(page.locator('[data-nav-id="catalog-1"]')).toBeFocused()
  // The ratings are known now, so the order is there at once.
  await chooseTvOption(page, page.locator('.catalog-toolbar').getByRole('combobox', { name: 'Year', exact: true }), new Date().getFullYear())
  await expect.poll(() => titles(page), { timeout: 800 }).toEqual(['Film 2', 'Film 4', 'Film 1', 'Film 3'])
})

test('each row on Home opens in full', async ({ page }) => {
  const asked: unknown[] = []
  page.on('request', request => { if (request.url().endsWith('/api/rpc')) { const { method, params } = request.postDataJSON(); if (method === 'catalog') asked.push(params) } })
  await page.goto('/')
  const all = page.locator('[data-nav-id="all-popular"]')
  await page.locator('[data-nav-id="popular-100"]').focus()
  await page.keyboard.press('ArrowUp'); await expect(all).toBeFocused()
  await page.keyboard.press('ArrowDown'); await expect(page.locator('[data-nav-id="popular-100"]')).toBeFocused()
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp')
  await expect(page.locator('[data-nav-id="new-100"]')).toBeFocused()
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp')
  await expect(page.locator('[data-nav-id="nav-home"]')).toBeFocused()
  asked.length = 0
  await all.click()
  await expect(page.getByRole('heading', { name: 'Films and series', exact: true })).toBeVisible()
  await expect(page.locator('.poster-grid .poster-card')).toHaveCount(4)
  expect(asked).toEqual([{ page: 1, sort: 'popular' }])
  await expect(page.getByRole('combobox', { name: 'Genre', exact: true })).toHaveCount(0)
  await page.getByRole('combobox', { name: 'Sort by', exact: true }).click()
  await expect(page.getByRole('option', { name: 'Best', exact: true })).toHaveCount(0)
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape')
  await expect(all).toBeFocused()
})

test('Continue watching and bookmarks open in full from Home', async ({ page }) => {
  await page.goto('/')
  await page.locator('[data-nav-id="nav-profile"]').click()
  await page.getByLabel('Username or email').fill('demo@example.test')
  await page.getByLabel('Password', { exact: true }).fill('demo-only')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.locator('[data-nav-id="nav-home"]').click()
  await page.locator('[data-nav-id="all-continue"]').click()
  await expect(page.getByRole('heading', { name: 'Continue watching', exact: true })).toBeVisible()
  await expect(page.locator('[data-nav-id="continue-100"]')).toContainText('Season 1 · Episode 1')
  await page.keyboard.press('Escape')
  await page.locator('[data-nav-id="all-bookmarks"]').click()
  await expect(page.getByRole('heading', { name: 'My bookmarks', exact: true })).toBeVisible()
  await expect(page.locator('[data-nav-id="bookmarks-100"]')).toBeVisible()
})

test('a person’s films are all on one screen', async ({ page }) => {
  await page.route('**/api/rpc', async route => {
    const { method, params } = route.request().postDataJSON()
    if (method !== 'person') return route.continue()
    await route.fulfill(reply({ id: '2', name: 'Actor', url: params.url, careers: [{ role: 'Actor', items: Array.from({ length: 35 }, (_, index) => film(index + 1)) }, { role: 'Producer', items: [film(1), film(2)] }] }))
  })
  await page.goto('/'); await page.locator('[data-nav-id="new-200"]').click()
  await page.locator('[data-nav-id="person-2"]').click()
  const grid = page.getByRole('region', { name: 'Actor', exact: true }).locator('.poster-grid')
  await expect(grid.locator('.poster-card')).toHaveCount(35)
  await grid.locator('.poster-card').first().focus()
  for (let index = 0; index < 6; index++) await page.keyboard.press('ArrowDown')
  await expect(grid.locator('.poster-card').nth(30)).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('[data-nav-id="career-2-Producer-1"]')).toBeFocused()
})

test('a list whose pages are left out stops asking for more', async ({ page }) => {
  const pages: number[] = []
  await page.route('**/api/rpc', async route => {
    const { method, params } = route.request().postDataJSON()
    if (method !== 'catalog' || !params.category) return route.continue()
    pages.push(params.page)
    await route.fulfill(reply({ page: params.page, hasMore: true, items: [] }))
  })
  await page.goto('/'); await page.locator('[data-nav-id="nav-films"]').click()
  await expect(page.getByText('Nothing found')).toBeVisible()
  await expect.poll(() => pages).toEqual([1, 2, 3])
  await page.waitForTimeout(500)
  expect(pages).toEqual([1, 2, 3])
})
