import { expect, test, type Page } from '@playwright/test'
import { chooseTvOption } from './tv-select'

const backend = 'http://127.0.0.1:5174'
test.beforeEach(async ({ request }) => { await request.post(backend + '/api/test/reset') })

const select = (page: Page, name: string) => page.locator('.settings-screen').getByRole('combobox', { name, exact: true })
const columns = (page: Page) => page.locator('.poster-grid').evaluate(grid => getComputedStyle(grid).gridTemplateColumns.split(' ').length)

test('interface settings apply at once and are kept', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.sidebar .clock')).toHaveCount(0)
  await page.locator('[data-nav-id="nav-settings"]').click()
  await expect(select(page, 'Language')).toBeFocused()
  await chooseTvOption(page, select(page, 'Cards per row'), 7)
  await chooseTvOption(page, select(page, 'Clock'), 1)
  await expect(page.locator('.sidebar .clock')).toHaveText(/^\d\d:\d\d$/)
  await page.reload()
  await expect(page.locator('.sidebar .clock')).toBeVisible()
  await page.locator('[data-nav-id="nav-films"]').click()
  await expect(page.locator('.poster-grid .poster-card').first()).toBeVisible()
  expect(await columns(page)).toBe(7)
  await page.locator('[data-nav-id="nav-settings"]').click()
  await expect(select(page, 'Cards per row')).toHaveAttribute('data-value', '7')
  await chooseTvOption(page, select(page, 'Cards per row'), 5)
  await page.locator('[data-nav-id="nav-films"]').click()
  await expect(page.locator('.poster-grid .poster-card').first()).toBeVisible()
  expect(await columns(page)).toBe(5)
})

test('the default quality is the one the player starts with', async ({ page }) => {
  await page.goto('/')
  await page.locator('[data-nav-id="nav-settings"]').click()
  await expect(select(page, 'Default quality')).toHaveText('Highest available')
  await chooseTvOption(page, select(page, 'Default quality'), '360p')
  await chooseTvOption(page, select(page, 'Seek step'), 30)
  await chooseTvOption(page, select(page, 'Play the next episode'), 0)
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('rezka.preferences')!))).toMatchObject({ quality: '360p', seekStep: 30, autoNext: false })
  await page.locator('[data-nav-id="nav-home"]').click()
  await page.locator('[data-nav-id="new-200"]').click()
  await page.locator('[data-nav-id="detail-play"]').click()
  await expect(page.locator('.player').getByRole('combobox', { name: 'Quality', exact: true })).toHaveAttribute('data-value', '360p')
})

test('checking the mirrors shows which ones respond', async ({ page }) => {
  const asked: string[] = []
  await page.route('**/api/rpc', async route => {
    const { method, params } = route.request().postDataJSON()
    if (method !== 'checkMirror') return route.continue()
    asked.push(params.mirror)
    if (params.mirror.includes('home')) return route.fulfill({ json: { returnValue: false, errorCode: 'HTTP_ERROR', errorText: 'The server returned HTTP 500.', retryable: true } })
    await route.continue()
  })
  await page.goto('/')
  await page.locator('[data-nav-id="nav-settings"]').click()
  await page.locator('[data-nav-id="settings-check"]').click()
  const row = (host: string) => page.locator('.mirror-checks li').filter({ has: page.getByText(host, { exact: true }) })
  await expect(page.locator('.mirror-checks li')).toHaveCount(6)
  await expect(row('rezka.fi')).toContainText('Works after sign-in')
  await expect(row('hdrezka-home.tv')).toContainText('The server returned HTTP 500.')
  await expect(row('hdrezka.ag')).toHaveText('hdrezka.agWorks')
  await expect(page.locator('[data-nav-id="settings-check"]')).toBeFocused()
  for (const line of await page.locator('.mirror-checks li').all()) await expect(line).toBeInViewport({ ratio: 1 })
  expect(new Set(asked).size).toBe(6)
  expect(asked).toHaveLength(6)
})
