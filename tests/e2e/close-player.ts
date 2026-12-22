import { expect, type Page } from '@playwright/test'

/** Back first clears the bar, if it is up, then asks for one more press, then closes. */
export async function closePlayer(page: Page) {
  for (let press = 0; press < 3 && await page.locator('video').count(); press++) await page.keyboard.press('Escape')
  await expect(page.locator('video')).toHaveCount(0)
}
