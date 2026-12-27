import { backend } from './servers'
import { expect, test, type Page } from '@playwright/test'
import { chooseTvOption } from './tv-select'

const mirror = 'https://hdrezka-home.tv'
const cors = { 'access-control-allow-origin': '*' }
const films = Array.from({ length: 120 }, (_, index) => ({ posicao: index + 1, imdbId: `tt${1000000 + index}`, titulo: `Film ${index + 1}`, tituloOriginal: `Film ${index + 1}`, ano: 1950 + index % 70, notaImdb: 9.3 - index / 100, idiomaOriginal: 'en' }))
let asked: string[], lists: string[]

test.beforeEach(async ({ page, request }) => {
  asked = []; lists = []
  await request.post(backend + '/api/test/reset')
  await page.addInitScript(() => { localStorage.setItem('rezka.language', 'en'); localStorage.setItem('rezka.preferences', JSON.stringify({ translate: false, checkUpdates: false })) })
  await page.route('https://raw.githubusercontent.com/**', route => { lists.push(route.request().url()); return route.fulfill({ headers: cors, contentType: 'text/plain', body: JSON.stringify(films) }) })
  await page.route('**/api/rpc', async route => {
    const { method, params } = route.request().postDataJSON()
    asked.push(method)
    if (method !== 'suggest') return route.continue()
    const items = params.query === 'Film 2' ? [
      { id: '9', url: `${mirror}/films/drama/9-other-2019.html`, title: 'Інше', originalTitle: 'Film 2', meta: '2019', type: 'movie' },
      { id: '100', url: `${mirror}/films/fiction/100-test.html`, title: 'Другий', originalTitle: 'Film 2', meta: '1951', type: 'movie' },
    ] : []
    return route.fulfill({ json: { returnValue: true, result: { items } } })
  })
  await page.goto('/')
})
const sort = (page: Page) => page.locator('.catalog-toolbar').getByRole('combobox', { name: 'Sort by', exact: true })
const cards = (page: Page) => page.locator('.poster-grid .poster-card')
async function openList(page: Page) {
  await page.locator('[data-nav-id="all-popular"]').click()
  await expect(cards(page).first()).toBeVisible()
  asked = []
  await chooseTvOption(page, sort(page), 'imdb')
  await expect(cards(page).first()).toContainText('Film 1')
}

test('Popular can show the best films of all time without asking the site for anything', async ({ page }) => {
  await openList(page)
  await expect(sort(page)).toHaveText('Best of all time (IMDb)')
  await expect(cards(page).first()).toContainText('9.3')
  await expect(cards(page).first()).toContainText('1950')
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('.poster-grid .poster-card:focus')).toHaveCount(1)
  await expect.poll(async () => { await page.keyboard.press('ArrowDown'); return cards(page).count() }, { intervals: [100], timeout: 15000 }).toBe(120)
  await expect(page.locator('.list-end')).toBeVisible()
  expect(asked).toEqual([])
  expect(lists).toHaveLength(1)

  await page.reload()
  await openList(page)
  expect(lists, 'The list is kept for a week').toHaveLength(1)
})

test('a film is looked for once, and Back returns to it in the list', async ({ page }) => {
  await openList(page)
  const second = cards(page).nth(1)
  await second.focus(); await page.keyboard.press('Enter')
  await expect(page.locator('.title-detail')).toBeVisible()
  expect(asked).toEqual(['suggest', 'details'])
  await page.keyboard.press('Escape')
  await expect(second).toBeFocused()
  asked = []
  await page.keyboard.press('Enter')
  await expect(page.locator('.title-detail')).toBeVisible()
  expect(asked).toEqual(['details'])
})

test('a film that the site does not have says so, and is not looked for again', async ({ page }) => {
  await openList(page)
  await cards(page).nth(4).click()
  await expect(page.getByRole('alert')).toContainText('This film was not found on the site.')
  await page.getByRole('button', { name: 'Retry', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('This film was not found on the site.')
  expect(asked).toEqual(['suggest'])
  await page.keyboard.press('Escape')
  await expect(cards(page).nth(4)).toBeFocused()
})

test('another source stands in for the first, and an error can be retried', async ({ page }) => {
  let isDown = true
  await page.route('https://raw.githubusercontent.com/**', route => {
    lists.push(route.request().url())
    if (isDown || lists.length % 2) return route.fulfill({ status: 404, headers: cors, body: 'Not found' })
    return route.fulfill({ headers: cors, body: JSON.stringify(films.map(film => ({ rank: film.posicao, id: film.imdbId, title: film.titulo, year: film.ano, rating: film.notaImdb }))) })
  })
  await page.locator('[data-nav-id="all-popular"]').click()
  await expect(cards(page).first()).toBeVisible()
  asked = []
  await chooseTvOption(page, sort(page), 'imdb')
  await expect(page.getByRole('alert')).toContainText('The IMDb list could not be loaded.')
  isDown = false
  await page.getByRole('button', { name: 'Retry', exact: true }).click()
  await expect(cards(page).first()).toContainText('Film 1')
  expect(lists).toHaveLength(4)
  expect(asked).toEqual([])
})

test('only film lists offer it, and it has no genres', async ({ page }) => {
  const options = async () => { await sort(page).click(); const names = await page.getByRole('option').locator('span:first-child').allTextContents(); await page.keyboard.press('Escape'); return names }
  await page.locator('[data-nav-id="nav-series"]').click()
  expect(await options()).not.toContain('Best of all time (IMDb)')
  await page.locator('[data-nav-id="nav-films"]').click()
  expect(await options()).toContain('Best of all time (IMDb)')
  const genre = page.getByRole('combobox', { name: 'Genre', exact: true })
  await expect(genre).toBeVisible()
  await chooseTvOption(page, sort(page), 'imdb')
  await expect(cards(page).first()).toContainText('Film 1')
  await expect(genre).toHaveCount(0)
})
