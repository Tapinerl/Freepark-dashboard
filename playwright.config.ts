import { defineConfig, devices } from '@playwright/test'
const port = Number(process.env.PLAYWRIGHT_PORT || 5173)
const baseURL = `http://127.0.0.1:${port}`
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  use: { baseURL, channel: 'msedge', trace: 'retain-on-failure' },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 1000 } },
    },
    {
      name: 'mobile',
      use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium', isMobile: true },
    },
  ],
  webServer: {
    command: `npm run dev -- --port ${port} --strictPort`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 30000,
    // Disposable browser-test identity; never load the developer's real project/session.
    env: {
      VITE_SUPABASE_URL: 'http://127.0.0.1:54321',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_browser_test_only',
      VITE_ADMIN_API_BASE_URL: 'http://127.0.0.1:3009',
      VITE_API_BASE_URL: '/backend',
      VITE_MAP_STYLE_URL: `${baseURL}/test-map-style.json`,
    },
  },
})
