import { expect, test } from '@playwright/test'
import { chooseTvOption } from './tv-select'

const backend = 'http://127.0.0.1:5174'
test.beforeEach(async ({ request }) => { await request.post(backend + '/api/test/reset') })

test('a collection opens its titles, can be sorted, and Back returns to its card', async ({ page }) => {
  const calls: any[] = []
  await page.route('**/api/rpc', async route => {
    const { method, params } = route.request().postDataJSON()
    const reply = (items: unknown[], hasMore = false) => route.fulfill({ json: { returnValue: true, result: { page: params.page || 1, hasMore, items } } })
    if (method === 'collections') {
      calls.push(params)
      const start = params.page === 2 ? 36 : 0
      return reply(Array.from({ length: params.page === 2 ? 2 : 36 }, (_, index) => ({ id: `${start + index}-netflix`, url: `https://hdrezka-home.tv/collections/${start + index}-netflix/`, title: `Подборка ${start + index}`, type: 'collection', count: 155 })), params.page !== 2)
    }
    if (method === 'catalog' && params.collection) {
      return reply([{ id: '5', title: `${params.collection} ${params.sort}`, url: 'https://hdrezka-home.tv/films/fiction/5-test.html', type: 'movie' }])
    }
    return route.continue()
  })
  await page.goto('/')
  await page.locator('[data-nav-id="nav-collections"]').click()
  const cards = page.locator('.poster-grid .poster-card')
  await expect(cards.first()).toContainText('Подборка 0')
  await expect(cards.first()).toContainText('Titles: 155')
  await expect(cards.first()).toBeFocused()
  await expect(page.locator('.catalog-toolbar')).toHaveCount(0)
  expect(calls).toEqual([{ page: 1 }])

  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(page.locator('.page-header h1')).toHaveText('Подборка 1')
  await expect(cards).toHaveText(/1-netflix new/)
  await expect(page.locator('[data-nav-id="nav-collections"]')).toHaveClass(/active/)
  await expect(page.locator('.catalog-toolbar').getByRole('combobox')).toHaveCount(1)
  await chooseTvOption(page, page.locator('.catalog-toolbar').getByRole('combobox', { name: 'Sort by', exact: true }), 'popular')
  await expect(cards).toHaveText(/1-netflix popular/)

  await page.keyboard.press('Escape')
  await expect(page.locator('.page-header h1')).toHaveText('Collections')
  await expect(cards.nth(1)).toBeFocused()
  await page.locator('.content-area').evaluate(element => { element.scrollTop = element.scrollHeight })
  await expect(cards).toHaveCount(38)
})
