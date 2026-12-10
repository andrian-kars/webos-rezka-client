import { expect, test } from '@playwright/test'
import { chooseTvOption } from './tv-select'

const backend = 'http://127.0.0.1:5174'
test.beforeEach(async ({ request }) => { await request.post(backend + '/api/test/reset') })

const capabilities = { progress: false, watched: false, episodeSync: false }

test('a mirror that is down can be changed from the connection screen', async ({ page }) => {
  const calls: any[] = []
  let mirror = 'https://hdrezka-home.tv'
  await page.route('**/api/rpc', async route => {
    const { method, params } = route.request().postDataJSON()
    calls.push({ method, params })
    if (method === 'configure') mirror = params.mirror
    if ((method === 'status' || method === 'configure') && mirror !== 'https://rezka.ag') return route.fulfill({ json: { returnValue: false, errorCode: 'HTTP_ERROR', errorText: 'The server returned HTTP 500.', retryable: true } })
    if (method === 'status' || method === 'configure') return route.fulfill({ json: { returnValue: true, result: { account: null, mirror, capabilities } } })
    await route.continue()
  })
  await page.goto('/')
  await expect(page.getByRole('alert')).toHaveText('The server returned HTTP 500.')
  await expect(page.getByRole('button', { name: 'Try connecting again', exact: true })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  const select = page.getByRole('combobox', { name: 'Mirror', exact: true })
  await expect(select).toBeFocused()
  await select.click()
  await page.keyboard.press('Escape')
  await expect(select).toBeFocused()
  await select.click()
  await page.getByRole('option', { name: 'hdrezka.ag', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('The server returned HTTP 500.')
  await expect(select).toHaveAttribute('data-value', 'https://hdrezka.ag')
  await select.click()
  await page.getByRole('option', { name: 'rezka.ag', exact: true }).click()
  await expect(page.locator('[data-nav-id="new-200"]')).toBeVisible()
  expect(calls.filter(call => call.method === 'configure').map(call => call.params.mirror)).toEqual(['https://hdrezka.ag', 'https://rezka.ag'])
})

test('a mirror that needs a sign-in opens on it and shows Home afterwards', async ({ page }) => {
  const account = { id: '7', name: 'demo', premium: true }
  let signedIn = false
  const methods: string[] = []
  await page.route('**/api/rpc', async route => {
    const { method } = route.request().postDataJSON()
    methods.push(method)
    if (method === 'login') signedIn = true
    if (method === 'status' || method === 'login') return route.fulfill({ json: { returnValue: true, result: signedIn ? { account, mirror: 'https://rezka.fi', capabilities } : { account: null, mirror: 'https://rezka.fi', signInRequired: true, capabilities } } })
    if (['continueWatching', 'bookmarks'].includes(method)) return route.fulfill({ json: { returnValue: true, result: { items: [], page: 1, hasMore: false } } })
    await route.continue()
  })
  await page.goto('/')
  await expect(page.getByText('This mirror opens only after you sign in.')).toBeVisible()
  await expect(page.getByLabel('Username or email')).toBeFocused()
  await page.getByRole('button', { name: 'Use another mirror', exact: true }).click()
  await expect(page.getByRole('combobox', { name: 'Mirror', exact: true })).toHaveAttribute('data-value', 'https://rezka.fi')
  await page.locator('[data-nav-id="nav-films"]').click()
  await expect(page.getByLabel('Username or email')).toBeFocused()
  expect(methods).not.toContain('catalog')
  await page.getByLabel('Username or email').fill('demo@example.test')
  await page.getByLabel('Password', { exact: true }).fill('demo-only')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.locator('[data-nav-id="new-200"]')).toBeVisible()
  await expect(page.locator('[data-nav-id="nav-home"]')).toHaveClass(/active/)
})
