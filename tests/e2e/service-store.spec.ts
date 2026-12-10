import { expect, test } from '@playwright/test'

const backend = 'http://127.0.0.1:5174'
test.beforeEach(async ({ request }) => { await request.post(backend + '/api/test/reset') })

test('the app keeps the TV service data and returns it when the service restarts', async ({ page }) => {
  await page.addInitScript(() => {
    const tv = window as any
    tv.calls = []
    tv.restartService = () => { tv.service = { id: 'service-' + Math.random(), revision: 0, ready: false } }
    tv.restartService()
    tv.PalmServiceBridge = class {
      onservicecallback = (_: string) => {}
      cancelled = false
      cancel() { this.cancelled = true }
      async call(_uri: string, text: string) {
        const { method, params, store } = JSON.parse(text)
        const service = tv.service
        tv.calls.push({ method, saved: store.saved })
        let reply: any
        if (!service.ready && !store.saved) reply = { returnValue: false, errorCode: 'STORE_REQUIRED', errorText: 'x', retryable: true }
        else {
          service.ready = true
          reply = await (await fetch('/api/rpc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ method, params }) })).json()
          if (method === 'login') service.revision = 1
          if (service.revision && store.revisions.session !== service.revision) reply.store = { id: service.id, parts: { session: { revision: service.revision, data: 'signed-in' } } }
        }
        setTimeout(() => { if (!this.cancelled) this.onservicecallback(JSON.stringify(reply)) })
      }
    }
  })
  await page.goto('/')
  await page.locator('[data-nav-id="nav-profile"]').click()
  await page.locator('.login-form input').first().fill('demo@example.test')
  await page.locator('.login-form input[type="password"]').fill('demo-only')
  await page.locator('.login-form button[type="submit"]').click()
  await expect.poll(() => page.evaluate(() => localStorage.getItem('rezka.service.session'))).toBe('signed-in')

  // The TV stopped the idle service while the app stayed open.
  await page.evaluate(() => { const tv = window as any; tv.restartService(); tv.calls = [] })
  await page.locator('[data-nav-id="nav-home"]').click()
  await expect(page.locator('.poster-card').first()).toBeVisible()
  expect(await page.evaluate(() => (window as any).calls.some((call: any) => call.saved?.session === 'signed-in'))).toBe(true)

  // The app itself was closed and opened again.
  await page.reload()
  await expect(page.locator('.poster-card').first()).toBeVisible()
  const calls = await page.evaluate(() => (window as any).calls)
  expect(calls[0]).toEqual({ method: 'status' })
  expect(calls[1]).toEqual({ method: 'status', saved: { session: 'signed-in' } })
})
