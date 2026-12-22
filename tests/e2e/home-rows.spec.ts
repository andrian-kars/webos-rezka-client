import { expect, test, type Page } from '@playwright/test'

const backend = 'http://127.0.0.1:5174'
let methods: string[]
test.beforeEach(async ({ page, request }) => {
  methods = []
  await request.post(backend + '/api/test/reset')
  page.on('request', request => { if (request.url().endsWith('/api/rpc')) methods.push(request.postDataJSON().method) })
})
async function login(page: Page) {
  await page.goto('/')
  await page.locator('[data-nav-id="nav-profile"]').click()
  await page.getByLabel('Username or email').fill('demo@example.test')
  await page.getByLabel('Password', { exact: true }).fill('demo-only')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Sign out of your account', exact: true })).toBeVisible()
  await page.locator('[data-nav-id="nav-home"]').click()
  await expect(page.locator('[data-nav-id="soon-200"]')).toBeVisible()
}

test('going back to Home asks again only for the rows of the account', async ({ page }) => {
  await login(page)
  await page.locator('[data-nav-id="popular-200"]').click()
  await expect(page.locator('[data-nav-id="detail-play"]')).toBeEnabled()
  methods = []
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-nav-id="popular-200"]')).toBeFocused()
  await expect.poll(() => [...methods].sort()).toEqual(['bookmarks', 'continueWatching'])
})

test('a series being watched opens at its episode from any row', async ({ page, request }) => {
  await request.post(backend + '/api/test/reset')
  await page.route('**/api/rpc', async route => {
    if (route.request().postDataJSON().method !== 'continueWatching') return route.fallback()
    const response = await route.fetch(), json = await response.json()
    if (json.result) json.result.items[0].progress = { ...json.result.items[0].progress, season: 1, episode: 3 }
    return route.fulfill({ response, json })
  })
  await login(page)
  await expect(page.locator('[data-nav-id="continue-100"]')).toContainText('Episode 3')
  await page.locator('[data-nav-id="new-100"]').click()
  await expect(page.locator('[data-nav-id="episode-1-3"]')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('[data-nav-id="detail-play"]')).toContainText('episode 3')
})
