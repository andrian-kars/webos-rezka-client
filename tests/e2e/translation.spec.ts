import { expect, test, type Page } from '@playwright/test'
import { chooseTvOption } from './tv-select'

const backend = 'http://127.0.0.1:5174'
const mirror = 'https://hdrezka-home.tv'
const breaking = { id: '646', url: `${mirror}/series/thriller/646-vo-vse-tyazhkie-2008-latest.html`, title: 'Во все тяжкие', type: 'series', meta: '2008-2013, США, Триллеры', poster: 'https://site.test/646.jpg' }
const spiders = { id: '2', url: `${mirror}/films/adventures/2-pauki-1919.html`, title: 'Пауки / Золотое море', type: 'movie', meta: '1919, Германия, Приключения', poster: 'https://site.test/2.jpg' }
const details = {
  ...breaking, originalTitle: 'Breaking Bad', imdb: 'tt0903747', year: '2008', description: 'Описание сериала', releaseDate: '20 января 2008 года', countries: ['США'], duration: '48 мин.', ageRating: '18+ только для взрослых', genres: ['Триллеры', 'Криминал'],
  translators: [{ id: '1', name: 'Дубляж' }], selectedTranslatorId: '1', episodes: [{ season: 1, episode: 1, title: 'Серия 1' }], actors: [{ id: '9', name: 'Аарон Пол', url: `${mirror}/person/9-aaron-paul/` }],
  schedule: [{ season: 1, episode: 1, title: 'Пилот', originalTitle: 'Pilot', airDate: '20 января 2008', state: 'aired' }],
}
const dictionary: Record<string, string> = { 'Во все тяжкие': 'У всі тяжкі', 'Пауки': 'Павуки', 'Описание сериала': 'Опис серіалу', 'Дубляж': 'Дубляж', 'Аарон Пол': 'Аарон Пол', 'Пилот': 'Пілот' }
const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
let texts: string[][], queries: string[], rpc: string[], english: Record<string, { value: string }>[]
const cors = { 'access-control-allow-origin': '*' }

test.use({ locale: 'uk-UA' })
test.beforeEach(async ({ page, request }) => {
  texts = []; queries = []; rpc = []; english = []
  await request.post(backend + '/api/test/reset')
  await page.addInitScript(() => { if (!localStorage.getItem('rezka.preferences')) localStorage.setItem('rezka.preferences', JSON.stringify({ translate: true })) })
  await page.route('**/api/rpc', async route => {
    const { method, params } = route.request().postDataJSON()
    rpc.push(method)
    const answer = (result: unknown) => route.fulfill({ json: { returnValue: true, result } })
    if (method === 'catalog') return answer({ items: [breaking, spiders], page: 1, hasMore: false })
    if (method === 'suggest') return answer({ items: [{ ...breaking, meta: '2008-2013', originalTitle: 'Breaking Bad' }] })
    if (method === 'details') return answer(params.url === breaking.url ? details : { ...details, ...spiders, imdb: undefined })
    return route.fallback()
  })
  await page.route('https://translate.googleapis.com/**', route => {
    const asked = new URLSearchParams(route.request().postData()!).getAll('q')
    texts.push(asked)
    return route.fulfill({ headers: cors, json: asked.map(text => dictionary[text] || `[${new URL(route.request().url()).searchParams.get('tl')}] ${text.length}`) })
  })
  await page.route('https://query.wikidata.org/**', route => {
    const query = new URLSearchParams(route.request().postData()!).get('query')!
    queries.push(query)
    const value = (text: string) => ({ value: text }), known = { item: value('Q1079'), imdb: value('tt0903747'), uk: value('Пуститися берега'), en: value('Breaking Bad') }
    if (query.includes('@en')) return route.fulfill({ headers: cors, json: { results: { bindings: english } } })
    return route.fulfill({ headers: cors, json: { results: { bindings: query.includes('?title') ? [{ ...known, title: value('Во все тяжкие'), date: value('2008-01-20T00:00:00Z'), series: value('1') }] : [known] } } })
  })
  await page.route('https://images.metahub.space/**', route => route.fulfill({ contentType: 'image/png', body: pixel }))
  await page.route('https://site.test/**', route => route.fulfill({ contentType: 'image/png', body: pixel }))
})
const card = (page: Page, id: string) => page.locator(`[data-nav-id="new-${id}"]`)
const russianOnly = /[ыэъё]/i

test('a page of posters is translated in a few requests to each service, and none to the site', async ({ page }) => {
  await page.goto('/')
  // The official name wins over the literal translation; without one the translation is used.
  await expect(card(page, '646').locator('.poster-title')).toHaveText('Пуститися берега')
  await expect(card(page, '2').locator('.poster-title')).toHaveText('Павуки')
  await expect(card(page, '646').locator('.poster-meta')).toHaveText('2008-2013, США, Трилери')
  await expect(card(page, '2').locator('.poster-meta')).toHaveText('1919, Німеччина, Пригоди')
  await expect(card(page, '646').locator('img')).toHaveAttribute('src', 'https://images.metahub.space/poster/medium/tt0903747/img')
  await expect(card(page, '2').locator('img')).toHaveAttribute('src', spiders.poster)
  // One for the page, and one more for the titles that Wikidata does not know in Russian.
  expect(texts).toHaveLength(2)
  await expect.poll(() => queries.length).toBe(2)
  expect(rpc.filter(method => !['status', 'catalog'].includes(method))).toEqual([])
  expect(await page.locator('.content-area').innerText()).not.toMatch(russianOnly)

  // Kept on the TV: the next start asks for nothing it already has.
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await page.reload()
  await expect(card(page, '646').locator('.poster-title')).toHaveText('Пуститися берега')
  await expect(card(page, '2').locator('.poster-title')).toHaveText('Павуки')
  await expect(card(page, '2').locator('img')).toHaveAttribute('src', spiders.poster)
  expect(texts).toHaveLength(2)
  expect(queries).toHaveLength(2)
})

for (const kind of ['film', 'series']) test(`an English name finds the original poster of a film, given a ${kind}`, async ({ page }) => {
  await page.route('https://translate.googleapis.com/**', route => route.request().url().includes('tl=en') ? route.fulfill({ headers: cors, json: new URLSearchParams(route.request().postData()!).getAll('q').map(() => 'Spiders 2') }) : route.fallback())
  english = [{ item: { value: 'Q5' }, title: { value: 'The Spiders II' }, date: { value: '1919-10-03T00:00:00Z' }, imdb: { value: 'tt0010726' }, ...(kind === 'series' ? { series: { value: '1' } } : {}) }]
  await page.goto('/')
  await expect(card(page, '2').locator('.poster-title')).toHaveText('Павуки')
  await expect(card(page, '2').locator('img')).toHaveAttribute('src', kind === 'film' ? 'https://images.metahub.space/poster/medium/tt0010726/img' : spiders.poster)
})

test("a title's page has no Russian left, and is found by its IMDb number", async ({ page }) => {
  await page.goto('/')
  await card(page, '646').click()
  await expect(page.locator('.detail-title h1')).toHaveText('Пуститися берега')
  await expect(page.locator('.detail-original-title')).toHaveText('Breaking Bad')
  await expect(page.locator('.detail-synopsis p')).toHaveText('Опис серіалу')
  await expect(page.locator('.detail-facts dd')).toHaveText(['20 січня 2008 р.', '2008–2013', 'США', '48 хв', '18+'])
  await expect(page.locator('.detail-genres li')).toHaveText(['Трилери', 'Кримінал'])
  await expect(page.locator('.episode-name')).toHaveText('Серія 1')
  await expect(page.locator('.schedule-title strong')).toHaveText('Пілот')
  await expect(page.locator('.schedule-date')).toHaveText('20 січня 2008 р.')
  expect(await page.locator('.content-area').innerText()).not.toMatch(russianOnly)
})

test('a title that only its page identifies gets its official name and poster', async ({ page }) => {
  await page.route('https://query.wikidata.org/**', async route => {
    const query = new URLSearchParams(route.request().postData()!).get('query')!
    if (query.includes('?title')) return route.fulfill({ headers: cors, json: { results: { bindings: [] } } })
    expect(query).toContain('"tt0903747"')
    return route.fallback()
  })
  await page.goto('/')
  await expect(card(page, '646').locator('.poster-title')).toHaveText('У всі тяжкі')
  await card(page, '646').click()
  await expect(page.locator('.detail-title h1')).toHaveText('Пуститися берега')
  await expect(page.locator('.detail-artwork img')).toHaveAttribute('src', /tt0903747/)
  await page.keyboard.press('Escape')
  await expect(card(page, '646').locator('.poster-title')).toHaveText('Пуститися берега')
})

test('two films with the same name and year are not guessed between', async ({ page }) => {
  await page.route('https://query.wikidata.org/**', route => route.fulfill({ headers: cors, json: { results: { bindings: ['Q1', 'Q2'].map(item => ({ item: { value: item }, title: { value: 'Пауки' }, date: { value: '1919-01-01T00:00:00Z' }, imdb: { value: 'tt00' + item.charCodeAt(1) + '00' }, uk: { value: 'Не той фільм' } })) } } }))
  await page.goto('/')
  await expect(card(page, '2').locator('.poster-title')).toHaveText('Павуки')
  await expect(card(page, '2').locator('img')).toHaveAttribute('src', spiders.poster)
})

test('without the translation services the site stays usable in its own words', async ({ page }) => {
  await page.route(/translate\.googleapis|query\.wikidata/, route => route.abort())
  await page.goto('/')
  await expect(card(page, '646').locator('.poster-title')).toHaveText('Во все тяжкие')
  await expect(card(page, '646').locator('img')).toHaveAttribute('src', breaking.poster)
  await expect(card(page, '2').locator('.poster-meta')).toHaveText('1919, Німеччина, Пригоди')
  await card(page, '646').click()
  await expect(page.locator('.detail-synopsis p')).toHaveText('Описание сериала')
})

test("a missing original poster gives way to the site's own", async ({ page }) => {
  await page.route('https://images.metahub.space/**', route => route.fulfill({ status: 404, body: '' }))
  await page.goto('/')
  await expect(card(page, '646').locator('img')).toHaveAttribute('src', breaking.poster)
  await expect(card(page, '646').locator('img')).toHaveClass(/loaded/)
})

test('English shows the original names, and switching the language asks the site for nothing', async ({ page }) => {
  await page.goto('/')
  await expect(card(page, '646').locator('.poster-title')).toHaveText('Пуститися берега')
  await page.locator('[data-nav-id="nav-settings"]').click()
  const before = rpc.length
  await chooseTvOption(page, page.locator('.language-select').getByRole('combobox'), 'en')
  await page.locator('[data-nav-id="nav-home"]').click()
  await expect(card(page, '646').locator('.poster-title')).toHaveText('Breaking Bad')
  await expect(card(page, '646').locator('.poster-meta')).toHaveText('2008-2013, USA, Thriller')
  expect(rpc.slice(before)).toEqual([])
})

test('a suggestion is remembered by its original name', async ({ page }) => {
  await page.goto('/')
  await page.locator('[data-nav-id="nav-search"]').click()
  await page.locator('#search-query').fill('пуститися')
  const suggestion = page.locator('.search-suggestion')
  await expect(suggestion.locator('.search-suggestion-title')).toHaveText('Пуститися берега')
  await expect(suggestion.locator('.search-suggestion-meta')).toHaveText('Серіали · Breaking Bad · 2008-2013')
  await suggestion.click()
  await expect(page.locator('.detail-title h1')).toHaveText('Пуститися берега')
  await page.keyboard.press('Escape')
  await page.locator('#search-query').fill('')
  await expect(page.locator('.search-history-query')).toHaveText('Breaking Bad')
})

test('Settings turns translation off, and then nothing is sent anywhere', async ({ page }) => {
  await page.goto('/')
  await expect(card(page, '646').locator('.poster-title')).toHaveText('Пуститися берега')
  await page.locator('[data-nav-id="nav-settings"]').click()
  await chooseTvOption(page, page.getByRole('combobox', { name: 'Перекладати з російської' }), '0')
  const sent = texts.length + queries.length
  await page.locator('[data-nav-id="nav-home"]').click()
  await expect(card(page, '646').locator('.poster-title')).toHaveText('Во все тяжкие')
  await card(page, '646').click()
  await expect(page.locator('.detail-synopsis p')).toHaveText('Описание сериала')
  expect(texts.length + queries.length).toBe(sent)
})
