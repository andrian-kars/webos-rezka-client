import { backend } from './servers'
import { test, expect, type Page } from '@playwright/test'

test.beforeEach(async ({ request }) => { await request.post(`${backend}/api/test/reset`) })

const voiceover = (page: Page) => page.getByRole('combobox', { name: 'Voiceover', exact: true })
async function options(page: Page) {
  await voiceover(page).click()
  const values = await page.getByRole('option').evaluateAll(items => items.map(item => (item as HTMLElement).dataset.value))
  await page.keyboard.press('Escape')
  return values
}
/** The calls the page makes from now on. */
function calls(page: Page) {
  const made: { method: string; params: Record<string, unknown> }[] = []
  page.on('request', request => { if (request.url().endsWith('/api/rpc')) made.push(request.postDataJSON()) })
  return made
}

test('of two voiceovers with one name only the Ukrainian one is offered, and it plays', async ({ page }) => {
  const made = calls(page)
  await page.goto('/')
  await page.locator('[data-nav-id="new-300"]').click()
  await expect(voiceover(page)).toHaveAttribute('data-value', '358')
  expect(await options(page)).toEqual(['358', '238'])
  // The film's page has everything, so its voiceover costs no second request.
  expect(made.filter(call => call.method === 'details')).toHaveLength(1)
  await page.locator('[data-nav-id="detail-play"]').click()
  await expect.poll(() => made.filter(call => call.method === 'streams').map(call => call.params.translatorId)).toEqual(['358'])
})

test('the original stays chosen for the next title', async ({ page }) => {
  await page.goto('/')
  await page.locator('[data-nav-id="new-300"]').click()
  await voiceover(page).click()
  await page.getByRole('option').nth(1).click()
  await expect(voiceover(page)).toHaveAttribute('data-value', '238')
  await page.keyboard.press('Escape')
  await page.locator('[data-nav-id="new-300"]').click()
  await expect(voiceover(page)).toHaveAttribute('data-value', '238')
})

test('without a Ukrainian voiceover all of them are offered', async ({ page }) => {
  await page.goto('/')
  await page.locator('[data-nav-id="new-200"]').click()
  await expect(voiceover(page)).toHaveAttribute('data-value', '1')
  expect(await options(page)).toEqual(['1', '2'])
})
