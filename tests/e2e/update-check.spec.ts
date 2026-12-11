import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { chooseTvOption } from './tv-select'

const backend = 'http://127.0.0.1:5174'
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
let asked: number
test.beforeEach(async ({ request }) => { asked = 0; await request.post(backend + '/api/test/reset') })

async function answer(page: Page, status: number, tag = '') {
  await page.route('https://api.github.com/**', route => { asked++; return route.fulfill({ status, headers: { 'access-control-allow-origin': '*' }, json: { tag_name: tag } }) })
}
/** Runs the app as it does on the TV, where it checks for updates by itself. */
async function likeOnTv(page: Page) {
  await page.addInitScript(() => {
    (window as any).PalmServiceBridge = class {
      onservicecallback = (_: string) => {}
      cancel() {}
      async call(_uri: string, text: string) { this.onservicecallback(await (await fetch('/api/rpc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: text })).text()) }
    }
  })
}
const check = (page: Page) => page.locator('[data-nav-id="settings-update"]')
const about = (page: Page) => page.locator('.settings-about')

test('Settings shows the version and checks for a newer one on request', async ({ page }) => {
  await answer(page, 200, 'v99.1.0')
  await page.goto('/')
  await page.locator('[data-nav-id="nav-settings"]').click()
  await expect(about(page)).toContainText('Version ' + version)
  expect(asked).toBe(0)
  await check(page).click()
  await expect(about(page)).toContainText('Version 99.1.0 is available')
  await expect(page.locator('[data-nav-id="nav-settings"]')).toContainText('99.1.0')
  await expect(check(page)).toBeFocused()
})

for (const [name, status, tag, text] of [
  ['the same version', 200, 'v' + version, 'You have the latest version.'],
  ['an older version', 200, 'v0.0.1', 'You have the latest version.'],
  ['nothing published', 404, '', 'No published version was found.'],
  ['an unexpected reply', 200, 'latest', 'Could not check for updates.'],
  ['an error', 503, '', 'Could not check for updates.'],
] as const) test('the check reports ' + name, async ({ page }) => {
  await answer(page, status, tag)
  await page.goto('/')
  await page.locator('[data-nav-id="nav-settings"]').click()
  await check(page).click()
  await expect(about(page)).toContainText(text)
  await expect(page.locator('.nav-badge')).toHaveCount(0)
})

test('on the TV the check runs once a day and can be turned off', async ({ page }) => {
  await likeOnTv(page); await answer(page, 200, 'v99.1.0')
  await page.goto('/')
  await expect(page.locator('.nav-badge')).toHaveText('99.1.0')
  await page.reload()
  await expect(page.locator('.nav-badge')).toHaveText('99.1.0')
  expect(asked).toBe(1)
  await page.locator('[data-nav-id="nav-settings"]').click()
  await chooseTvOption(page, page.getByRole('combobox', { name: 'Check for updates once a day', exact: true }), 0)
  await page.evaluate(() => localStorage.removeItem('rezka.update'))
  await page.reload()
  await expect(page.locator('[data-nav-id="nav-settings"]')).toBeVisible()
  await page.waitForTimeout(300)
  expect(asked).toBe(1)
})

test('a failed check on the TV stays silent', async ({ page }) => {
  await likeOnTv(page); await answer(page, 500)
  await page.goto('/')
  await expect(page.locator('[data-nav-id="nav-home"]')).toBeVisible()
  await expect.poll(() => asked).toBe(1)
  await expect(page.locator('.nav-badge')).toHaveCount(0)
})
