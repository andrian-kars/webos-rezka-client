import { expect, test, type Page } from '@playwright/test'
import { chooseTvOption } from './tv-select'

const backend = 'http://127.0.0.1:5174'
let methods: string[]
test.beforeEach(async ({ page, request }) => {
  await request.post(backend + '/api/test/reset')
  methods = []
  await page.route('**/api/rpc', async route => { methods.push(route.request().postDataJSON().method); await route.fallback() })
})
async function login(page: Page) {
  await page.goto('/'); await page.locator('[data-nav-id="nav-profile"]').click()
  await page.getByLabel('Username or email').fill('demo@example.test')
  await page.getByLabel('Password', { exact: true }).fill('demo-only')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.locator('[data-nav-id="nav-bookmarks"]')).toBeVisible()
}
const rows = (page: Page) => page.locator('button.update-row')
const list = (page: Page) => page.getByRole('combobox', { name: 'Account list', exact: true })
const count = (method: string) => methods.filter(item => item === method).length

test('New episodes shows my series first and all series on request', async ({ page }) => {
  await login(page)
  await page.locator('[data-nav-id="nav-updates"]').click()
  await expect(rows(page)).toHaveCount(1)
  await expect(rows(page).first()).toBeFocused()
  await expect(rows(page).first()).toContainText('Тестовый сериал')
  await expect(rows(page).first()).toContainText('Season 1 · Episode 2')
  await expect(rows(page).first()).toContainText('Тестовая озвучка, Оригинал')
  await page.keyboard.press('ArrowUp')
  await expect(page.getByRole('combobox', { name: 'Show', exact: true })).toBeFocused()
  await chooseTvOption(page, page.getByRole('combobox', { name: 'Show', exact: true }), 'all')
  await expect(rows(page)).toHaveCount(3)
  await expect(page.locator('.update-day h2')).toHaveText(['Today', 'Yesterday'])
  await expect(rows(page).nth(2)).toContainText('Season 1 · Episode 3–4')
  await page.keyboard.press('ArrowDown')
  await expect(rows(page).first()).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(rows(page).nth(1)).toBeFocused()
})

test('an episode opens its series on that episode, and Back does not load the list again', async ({ page }) => {
  await login(page)
  await page.locator('[data-nav-id="nav-updates"]').click()
  await rows(page).first().click()
  await expect(page.locator('.title-detail')).toBeVisible()
  await expect(page.locator('[data-nav-id="episode-1-2"]')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  await expect(rows(page).first()).toBeFocused()
  expect(count('newEpisodes')).toBe(1)
})

test('a guest sees all series, and a failed load can be retried', async ({ page }) => {
  let fail = true
  await page.route('**/api/rpc', async route => route.request().postDataJSON().method === 'newEpisodes' && fail ? route.fulfill({ json: { returnValue: false, errorCode: 'NETWORK_ERROR', errorText: 'Could not reach the site. Check your connection.' } }) : route.fallback())
  await page.goto('/')
  await page.locator('[data-nav-id="nav-updates"]').click()
  await expect(page.getByRole('button', { name: 'Retry', exact: true })).toBeFocused()
  fail = false
  await page.keyboard.press('Enter')
  await expect(rows(page)).toHaveCount(3)
  await expect(rows(page).first()).toBeFocused()
  await expect(page.getByRole('combobox', { name: 'Show', exact: true })).toHaveCount(0)
})

test('a bookmark list is created, renamed and deleted', async ({ page }) => {
  await login(page)
  await page.locator('[data-nav-id="nav-bookmarks"]').click()
  await expect(page.locator('[data-nav-id="bookmarks-100"]')).toBeVisible()
  await expect(page.locator('[data-nav-id="list-rename"], [data-nav-id="list-delete"]')).toHaveCount(0)

  await page.locator('[data-nav-id="list-new"]').click()
  await expect(page.getByLabel('List name')).toBeFocused()
  await expect(page.getByRole('button', { name: 'Create', exact: true })).toBeDisabled()
  await page.getByLabel('List name').fill('На выходные')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(list(page)).toHaveText('На выходные (0)')
  await expect(page.locator('[data-nav-id="list-new"]')).toBeFocused()
  await expect(page.getByText('Nothing found')).toBeVisible()

  await page.locator('[data-nav-id="list-rename"]').click()
  await expect(page.getByLabel('List name')).toHaveValue('На выходные')
  await page.getByLabel('List name').fill('Комедии')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(list(page)).toHaveText('Комедии (0)')

  await page.locator('[data-nav-id="list-delete"]').click()
  await expect(page.getByRole('dialog')).toContainText('Delete the list “Комедии”?')
  await expect(page.getByRole('button', { name: 'Keep the list', exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(count('deleteBookmarkList')).toBe(0)

  await page.locator('[data-nav-id="list-delete"]').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete list', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(list(page)).toHaveText('All bookmarks')
  await expect(page.locator('[data-nav-id="bookmarks-100"]')).toBeVisible()
  await expect(page.locator('.content-area :focus')).toHaveCount(1)
})

test('deleting a list with bookmarks says how many, and a refusal keeps the dialog', async ({ page }) => {
  await login(page)
  await page.locator('[data-nav-id="nav-bookmarks"]').click()
  await chooseTvOption(page, list(page), '1')
  await page.route('**/api/rpc', async route => route.request().postDataJSON().method === 'deleteBookmarkList' ? route.fulfill({ json: { returnValue: false, errorCode: 'SERVER_REJECTED', errorText: 'The site did not accept the change to the list.' } }) : route.fallback())
  await page.locator('[data-nav-id="list-delete"]').click()
  await expect(page.getByRole('dialog')).toContainText('its bookmarks (1) will be deleted')
  await page.getByRole('dialog').getByRole('button', { name: 'Delete list', exact: true }).click()
  await expect(page.getByRole('dialog').getByRole('alert')).toHaveText('The site did not accept the change to the list.')
  await page.keyboard.press('Escape')
  await expect(list(page)).toHaveText('Избранное (1)')
})

test('a list can be made while adding a title to bookmarks', async ({ page }) => {
  await login(page)
  await page.locator('[data-nav-id="nav-films"]').click()
  await page.locator('[data-nav-id="catalog-200"]').click()
  await page.locator('[data-nav-id="detail-bookmark"]').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'New list', exact: true }).click()
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(dialog.getByRole('heading')).toHaveText('My bookmarks')
  await dialog.getByRole('button', { name: 'New list', exact: true }).click()
  await page.getByLabel('List name').fill('Потом')
  await page.keyboard.press('Enter')
  await expect(dialog.getByRole('heading')).toHaveText('My bookmarks')
  await expect(dialog.getByRole('combobox')).toHaveText('Потом')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('[data-nav-id="detail-bookmark"]')).toBeFocused()
})
