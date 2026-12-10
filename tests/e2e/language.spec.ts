import { expect, test } from '@playwright/test'
import { chooseTvOption } from './tv-select'

const backend = 'http://127.0.0.1:5174'
test.beforeEach(async ({ request }) => { await request.post(backend + '/api/test/reset') })

test.describe('on a Ukrainian TV', () => {
  test.use({ locale: 'uk-UA' })
  test('the interface starts in Ukrainian, switches to English and remembers the choice', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('lang', 'uk')
    await expect(page.locator('[data-nav-id="nav-home"]')).toHaveText('Головна')
    await page.locator('[data-nav-id="nav-settings"]').click()
    await chooseTvOption(page, page.locator('.language-select').getByRole('combobox'), 'en')
    await expect(page.locator('[data-nav-id="nav-home"]')).toHaveText('Home')
    await expect(page.getByRole('combobox', { name: 'Language', exact: true })).toBeFocused()
    await page.reload()
    await expect(page.locator('[data-nav-id="nav-home"]')).toHaveText('Home')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  })
})

test.describe('on a Russian TV', () => {
  test.use({ locale: 'ru-RU' })
  test('the interface falls back to Ukrainian', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('[data-nav-id="nav-home"]')).toHaveText('Головна')
  })
})

test('service errors are translated and the language can be changed without a connection', async ({ page }) => {
  await page.route('**/api/rpc', route => route.fulfill({ json: { returnValue: false, errorCode: 'NETWORK_ERROR', errorText: 'Could not reach the site. Check your connection.', retryable: true } }))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'No connection' })).toBeVisible()
  await page.getByRole('button', { name: 'Українська' }).click()
  await expect(page.getByRole('heading', { name: "Немає з'єднання" })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveText("Не вдалося зв'язатися із сайтом. Перевірте з'єднання.")
})
