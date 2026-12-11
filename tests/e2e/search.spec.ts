import { expect, test, type Page } from '@playwright/test'
import { chooseTvOption } from './tv-select'

const backend = 'http://127.0.0.1:5174'
const card = (id: number, path: string, title: string, meta: string) => ({ id: String(id), title, meta, url: `https://hdrezka-home.tv/${path}/${id}-test.html`, type: path.startsWith('series') ? 'series' : 'movie' })
const pages = [
  [card(1, 'films/action', 'Дюна', '2021, США, Боевики'), card(2, 'films/drama', 'Дюна старая', '1984, США, Драмы'), card(3, 'series/drama', 'Дюна: Пророчество', '2024 - ..., США, Драмы')],
  [card(4, 'cartoons/comedy', 'Дюна мульт', '1984, США, Комедии')],
]
let calls: { method: string; query: string; page?: number }[]
test.beforeEach(async ({ page, request }) => {
  await request.post(backend + '/api/test/reset')
  calls = []
  await page.route('**/api/rpc', async route => {
    const { method, params } = route.request().postDataJSON()
    if (method !== 'search' && method !== 'suggest') { await route.fallback(); return }
    calls.push({ method, ...params })
    const number = params.page || 1
    await route.fulfill({ json: { returnValue: true, result: method === 'suggest' ? { items: pages[0]!.map(item => ({ ...item, rating: '7.5' })) } : { items: pages[number - 1], page: number, hasMore: number < 2 } } })
  })
  await page.goto('/')
  await page.locator('[data-nav-id="nav-search"]').click()
})
const input = (page: Page) => page.getByLabel('Film or series title')
const suggestions = (page: Page) => page.getByRole('region', { name: 'Suggestions' }).getByRole('button')
const select = (page: Page, name: string) => page.locator('.search-filters').getByRole('combobox', { name, exact: true })
const titles = (page: Page) => page.locator('.poster-grid .poster-title')

test('typing asks once for suggestions and never for the full search', async ({ page }) => {
  await input(page).pressSequentially('дюна', { delay: 40 })
  await expect(suggestions(page)).toHaveCount(3)
  await expect(suggestions(page).first()).toContainText('Дюна')
  await expect(suggestions(page).first()).toContainText('Films · 2021, США, Боевики')
  await page.waitForTimeout(700)
  expect(calls).toEqual([{ method: 'suggest', query: 'дюна' }])
  await input(page).fill('д')
  await expect(suggestions(page)).toHaveCount(0)
  await page.waitForTimeout(700)
  expect(calls).toHaveLength(1)
})

test('a suggestion opens its title, and Back returns to it', async ({ page }) => {
  await input(page).fill('дюна')
  await expect(suggestions(page)).toHaveCount(3)
  await input(page).focus()
  await page.keyboard.press('ArrowDown')
  await expect(suggestions(page).first()).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(suggestions(page).nth(1)).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  await expect(page.getByRole('button', { name: 'Find', exact: true })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(suggestions(page).first()).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page.locator('.title-detail')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(suggestions(page).nth(1)).toBeFocused()
  await expect(input(page)).toHaveValue('дюна')
  expect(calls).toHaveLength(1)
})

test('Find replaces the suggestions with results, and failed suggestions stay silent', async ({ page }) => {
  await input(page).fill('дюна')
  await expect(suggestions(page)).toHaveCount(3)
  await page.keyboard.press('Enter')
  await expect(titles(page)).toHaveCount(4)
  await expect(suggestions(page)).toHaveCount(0)

  await page.route('**/api/rpc', async route => route.request().postDataJSON().method === 'suggest' ? route.fulfill({ json: { returnValue: false, errorCode: 'NETWORK_ERROR', errorText: 'x' } }) : route.fallback())
  await input(page).fill('дюна 2')
  await page.waitForTimeout(900)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.getByRole('button', { name: 'Find', exact: true }).click()
  await expect(titles(page)).toHaveCount(4)
})

test('results are filtered by type, genre and year', async ({ page }) => {
  await input(page).fill('дюна')
  await page.keyboard.press('Enter')
  await expect(titles(page)).toHaveCount(4)
  await chooseTvOption(page, select(page, 'Year'), '1984')
  await expect(titles(page)).toHaveText(['Дюна старая', 'Дюна мульт'])
  await select(page, 'Type').click()
  // Only what the other filters leave is offered.
  await expect(page.getByRole('option').locator('span:first-child')).toHaveText(['All types', 'Cartoons', 'Films'])
  await page.keyboard.press('Escape')
  await chooseTvOption(page, select(page, 'Type'), 'films')
  await expect(titles(page)).toHaveText(['Дюна старая'])
  await expect(page.locator('.search-filters').getByRole('combobox')).toHaveCount(3)
  await page.locator('.poster-grid .poster-card').first().click()
  await expect(page.locator('.title-detail')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(titles(page)).toHaveText(['Дюна старая'])
  await chooseTvOption(page, select(page, 'Type'), '')
  await chooseTvOption(page, select(page, 'Year'), '')
  await expect(titles(page)).toHaveCount(4)

  await chooseTvOption(page, select(page, 'Genre'), 'drama')
  await expect(titles(page)).toHaveCount(2)
  await input(page).fill('другое')
  await page.keyboard.press('Enter')
  await expect(titles(page)).toHaveCount(4)
  await expect(select(page, 'Genre')).toHaveText('All genres')
})

test('a filtered list loads more only when asked', async ({ page }) => {
  let more = true
  await page.route('**/api/rpc', async route => {
    const { method, params } = route.request().postDataJSON()
    if (method !== 'search') { await route.fallback(); return }
    calls.push({ method, ...params })
    const items = Array.from({ length: 30 }, (_, index) => card((params.page || 1) * 100 + index, index ? 'films/action' : 'series/drama', `Фильм ${params.page || 1}-${index}`, `${2000 + index}, США`))
    await route.fulfill({ json: { returnValue: true, result: { items, page: params.page || 1, hasMore: more } } })
  })
  await input(page).fill('фильм')
  await page.keyboard.press('Enter')
  await expect(titles(page).first()).toBeVisible()
  await chooseTvOption(page, select(page, 'Type'), 'series')
  const loaded = calls.filter(call => call.method === 'search').length
  await expect(titles(page)).toHaveCount(loaded)
  await page.waitForTimeout(500)
  expect(calls.filter(call => call.method === 'search')).toHaveLength(loaded)
  more = false
  await page.getByRole('button', { name: 'Look through more results' }).click()
  await expect(titles(page)).toHaveCount(loaded + 1)
  await expect(page.getByRole('button', { name: 'Look through more results' })).toHaveCount(0)
})

test('the remote reaches the filters between the search field and the results', async ({ page }) => {
  await input(page).fill('дюна')
  await page.keyboard.press('Enter')
  await expect(titles(page)).toHaveCount(4)
  await page.getByRole('region', { name: 'Recent searches' }).getByRole('button', { name: 'дюна', exact: true }).focus()
  await page.keyboard.press('ArrowDown')
  await expect(select(page, 'Type')).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(select(page, 'Genre')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('.poster-grid .poster-card:focus')).toHaveCount(1)
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  await expect(page.locator('.search-history-query').first()).toBeFocused()
})
