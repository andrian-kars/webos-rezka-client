import { expect, test, type Page } from '@playwright/test'
import { chooseTvOption } from './tv-select'

const backend = 'http://127.0.0.1:5174'
test.beforeEach(async ({ page, request }) => {
  await request.post(backend + '/api/test/reset')
  await page.route('**/api/rpc', async route => {
    const { method, params } = route.request().postDataJSON()
    if (method !== 'catalog' || !params.category) { await route.continue(); return }
    const name = [params.category, params.genre || 'all', params.sort, params.year].filter(Boolean).join(' ')
    const items = [1, 2, 3].map(id => ({ id: name + id, title: `${name} ${id}`, url: `https://hdrezka-home.tv/films/fiction/10${id}-test.html`, type: 'movie' }))
    await route.fulfill({ json: { returnValue: true, result: { page: 1, hasMore: false, items } } })
  })
  await page.goto('/')
  await page.locator('[data-nav-id="nav-films"]').click()
})
const select = (page: Page, name: string) => page.locator('.catalog-toolbar').getByRole('combobox', { name, exact: true })
const firstCard = (page: Page) => page.locator('.poster-grid .poster-card').first()

test('a category opens on its titles and filters by genre and order', async ({ page }) => {
  await expect(firstCard(page)).toContainText('films all new 1')
  await expect(firstCard(page)).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(select(page, 'Genre')).toBeFocused()

  await chooseTvOption(page, select(page, 'Genre'), 'action')
  await expect(firstCard(page)).toContainText('films action new 1')
  await expect(select(page, 'Genre')).toBeFocused()
  await expect(select(page, 'Genre')).toHaveText('Action')

  await chooseTvOption(page, select(page, 'Sort by'), 'watching')
  await expect(firstCard(page)).toContainText('films action watching 1')
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('.poster-grid .poster-card:focus')).toHaveCount(1)
})

test('Best adds a year, which leaves with it', async ({ page }) => {
  await expect(select(page, 'Year')).toHaveCount(0)
  await chooseTvOption(page, select(page, 'Sort by'), 'best')
  await expect(firstCard(page)).toContainText('films all best 1')
  const year = new Date().getFullYear() - 1
  await chooseTvOption(page, select(page, 'Year'), year)
  await expect(firstCard(page)).toContainText(`films all best ${year} 1`)
  await chooseTvOption(page, select(page, 'Genre'), 'drama')
  await expect(firstCard(page)).toContainText(`films drama best ${year} 1`)
  await chooseTvOption(page, select(page, 'Year'), 0)
  await expect(firstCard(page)).toContainText('films drama best 1')
  await chooseTvOption(page, select(page, 'Sort by'), 'popular')
  await expect(firstCard(page)).toContainText('films drama popular 1')
  await expect(select(page, 'Year')).toHaveCount(0)
})

test('Home has rows for what is watched now and coming soon', async ({ page }) => {
  await page.locator('[data-nav-id="nav-home"]').click()
  await expect(page.locator('.section-heading h2')).toHaveText(['New', 'Popular', 'Watching now', 'Coming soon'])
  await expect(page.locator('.shelf .poster-row')).toHaveCount(4)
})

test('Back from a title keeps the filters, and the menu clears them', async ({ page }) => {
  await chooseTvOption(page, select(page, 'Genre'), 'comedy')
  await chooseTvOption(page, select(page, 'Sort by'), 'popular')
  await firstCard(page).click()
  await expect(page.locator('.title-detail')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(firstCard(page)).toContainText('films comedy popular 1')
  await expect(select(page, 'Genre')).toHaveText('Comedy')
  await expect(select(page, 'Sort by')).toHaveText('Popular')

  await page.locator('[data-nav-id="nav-films"]').click()
  await expect(firstCard(page)).toContainText('films all new 1')
  await expect(select(page, 'Genre')).toHaveText('All genres')
})

test('genres belong to the category and are sorted in the interface language', async ({ page }) => {
  await page.locator('[data-nav-id="nav-animation"]').click()
  await select(page, 'Genre').click()
  const options = await page.getByRole('option').locator('span:first-child').allTextContents()
  expect(options[0]).toBe('All genres')
  expect(options).toContain('Mecha')
  expect(options).not.toContain('Westerns')
  expect(options.slice(1)).toEqual(options.slice(1).sort((a, b) => a.localeCompare(b, 'en')))
})
