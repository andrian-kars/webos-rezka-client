import { expect, test, type Page } from '@playwright/test'

const backend = 'http://127.0.0.1:5174'
let methods: string[]
test.beforeEach(async ({ page, request }) => {
  await request.post(backend + '/api/test/reset')
  methods = []
  await page.route('**/api/rpc', async route => { methods.push(route.request().postDataJSON().method); await route.fallback() })
})
async function openTitle(page: Page, id: string) {
  await page.goto('/')
  await page.locator(`.poster-card[data-nav-id$="-${id}"]`).first().click()
  await expect(page.locator('.title-detail')).toBeVisible()
}
const toggle = (page: Page) => page.locator('[data-nav-id="detail-comments"]')
const comments = (page: Page) => page.locator('button.comment')
const loads = () => methods.filter(item => item === 'comments').length

test('comments stay closed and unloaded until they are opened', async ({ page }) => {
  await openTitle(page, '100')
  await expect(toggle(page)).toHaveText('Show comments (4)')
  await expect(comments(page)).toHaveCount(0)
  expect(loads()).toBe(0)
  await toggle(page).click()
  await expect(comments(page)).toHaveCount(3)
  await expect(comments(page).first()).toBeFocused()
  await toggle(page).click()
  await expect(comments(page)).toHaveCount(0)
  await toggle(page).click()
  await expect(comments(page)).toHaveCount(3)
  expect(loads()).toBe(1)
})

test('the remote reaches comments from the cast and moves through them', async ({ page }) => {
  await openTitle(page, '100')
  await page.locator('.person-card').first().focus()
  await page.keyboard.press('ArrowDown')
  await expect(toggle(page)).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(page.locator('.person-card').first()).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(comments(page).first()).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(comments(page).nth(1)).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(comments(page).nth(2)).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('[data-nav-id="comments-more"]')).toBeFocused()
  await page.keyboard.press('Enter')
  // The site repeats a comment when a new one arrives between two pages.
  await expect(comments(page)).toHaveCount(4)
  await expect(comments(page).nth(3)).toBeFocused()
  await expect(page.locator('[data-nav-id="comments-more"]')).toHaveCount(0)
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowUp')
  await expect(toggle(page)).toBeFocused()
})

test('spoilers and long comments open with OK', async ({ page }) => {
  await openTitle(page, '100')
  await toggle(page).click()
  const spoiler = comments(page).nth(1)
  await expect(spoiler).not.toContainText('секретный финал')
  await expect(spoiler).toContainText('Press OK to show the spoiler')
  await spoiler.focus()
  await page.keyboard.press('Enter')
  await expect(spoiler).toContainText('секретный финал')
  await expect(spoiler).toBeFocused()
  const long = comments(page).first()
  await expect(long).toContainText('Press OK to read in full')
  const height = (await long.boundingBox())!.height
  await long.focus()
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await long.boundingBox())!.height).toBeGreaterThan(height)
  await expect(comments(page).nth(2)).not.toContainText('Press OK')
})

test('a title without comments says so, and a failed load can be retried', async ({ page }) => {
  let fail = true
  await page.route('**/api/rpc', async route => route.request().postDataJSON().method === 'comments' && fail ? route.fulfill({ json: { returnValue: false, errorCode: 'NETWORK_ERROR', errorText: 'Could not reach the site. Check your connection.' } }) : route.fallback())
  await openTitle(page, '200')
  await expect(toggle(page)).toHaveText('Show comments')
  await toggle(page).click()
  const retry = page.locator('.detail-comments').getByRole('button', { name: 'Retry', exact: true })
  await expect(retry).toBeVisible()
  fail = false
  await retry.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.detail-comments')).toContainText('There are no comments yet.')
  await expect(toggle(page)).toBeFocused()
})
