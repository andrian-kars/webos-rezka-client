import { defineConfig } from '@playwright/test'
import { ports, site } from './tests/e2e/servers'

const workers = process.env.CI ? 2 : 8

// The browser can reach this computer only: no test may send anything to the site, its image host or any other server.
export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30000,
  fullyParallel: true,
  workers,
  use: { baseURL: site, channel: 'chrome', launchOptions: { args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost'] }, viewport: { width: 1920, height: 1080 }, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  webServer: Array.from({ length: workers }, (_, worker) => {
    const { web, service } = ports(worker)
    return { command: 'npm run dev -- --fixture', url: `http://127.0.0.1:${web}`, env: { WEB_PORT: String(web), SERVICE_PORT: String(service) }, reuseExistingServer: false, timeout: 60000 }
  }),
})
