import { backend } from './servers'
import { expect, test, type Page } from '@playwright/test'

test.beforeEach(async ({ request }) => { await request.post(backend + '/api/test/reset') })
const film = (id: number) => ({ id: String(id), title: `Film ${id}`, url: `https://hdrezka-home.tv/films/drama/${id}-x.html`, type: 'movie' })
const reply = (result: unknown) => ({ json: { returnValue: true, result } })

test('each row on Home opens in full', async ({ page }) => {
  const asked: unknown[] = []
  page.on('request', request => { if (request.url().endsWith('/api/rpc')) { const { method, params } = request.postDataJSON(); if (method === 'catalog') asked.push(params) } })
  await page.goto('/')
  const all = page.locator('[data-nav-id="all-popular"]')
  await page.locator('[data-nav-id="popular-100"]').focus()
  // It is the last thing in the row, so it never stands in the way of Up and Down.
  const count = await page.locator('[data-nav-id^="popular-"]').count()
  for (let index = 0; index < count; index++) await page.keyboard.press('ArrowRight')
  await expect(all).toBeFocused()
  await page.locator('[data-nav-id="popular-100"]').focus()
  await page.keyboard.press('ArrowUp')
  await expect(page.locator('[data-nav-id="new-100"]')).toBeFocused()
  await page.keyboard.press('ArrowUp')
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

test('a list that stops at hidden pages offers to look further, and a list that ends says so', async ({ page }) => {
  const pages: number[] = []
  await page.route('**/api/rpc', async route => {
    const { method, params } = route.request().postDataJSON()
    if (method !== 'catalog' || !params.category) return route.continue()
    pages.push(params.page)
    // Page 1 has films, pages 2 to 4 only hidden ones, page 5 has one more film and is the last.
    const items = params.page === 1 ? Array.from({ length: 3 }, (_, index) => film(index + 1)) : params.page === 5 ? [film(50)] : []
    await route.fulfill(reply({ page: params.page, hasMore: params.page < 5, items }))
  })
  await page.goto('/'); await page.locator('[data-nav-id="nav-films"]').click()
  const further = page.locator('[data-nav-id="list-further"]')
  await expect(further).toBeVisible()
  expect(pages).toEqual([1, 2, 3, 4])
  await expect(page.locator('.list-end')).toHaveCount(0)
  await further.click()
  await expect(page.locator('[data-nav-id="catalog-50"]')).toBeVisible()
  await expect(page.locator('.list-end')).toHaveText('End of the list')
  await expect(further).toHaveCount(0)
  expect(pages).toEqual([1, 2, 3, 4, 5])
})

test('a page that fails to load shows its error where the list stops', async ({ page }) => {
  await page.route('**/api/rpc', async route => {
    const { method, params } = route.request().postDataJSON()
    if (method !== 'catalog' || !params.category) return route.continue()
    if (params.page === 1) return route.fulfill(reply({ page: 1, hasMore: true, items: Array.from({ length: 30 }, (_, index) => film(index + 1)) }))
    return route.fulfill({ json: { returnValue: false, errorCode: 'HTTP_ERROR', errorText: 'The server returned HTTP 503.', retryable: true } })
  })
  await page.goto('/'); await page.locator('[data-nav-id="nav-films"]').click()
  await page.locator('[data-nav-id="catalog-30"]').focus()
  await page.locator('.content-area').evaluate(element => { element.scrollTop = element.scrollHeight })
  const error = page.locator('.pagination-error')
  await expect(error).toBeVisible()
  await expect.poll(() => error.evaluate(element => { const rect = element.getBoundingClientRect(), root = element.closest('.content-area')!.getBoundingClientRect(); return rect.bottom <= root.bottom + 1 })).toBe(true)
  await expect(page.locator('.list-end')).toHaveCount(0)
})
