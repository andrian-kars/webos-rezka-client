import type { Page } from '@playwright/test'

/** Moves the app's clock on. What it has loaded from the site is used again until it is some minutes old. */
export async function later(page: Page, minutes: number) {
  await page.evaluate(minutes => { const now = Date.now.bind(Date); Date.now = () => now() + minutes * 60000 }, minutes)
}
