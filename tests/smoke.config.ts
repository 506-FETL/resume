import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4177'

export default defineConfig({
  testDir: './smoke',
  outputDir: './.cache/smoke',
  forbidOnly: !!process.env.CI,
  workers: 1,
  use: { baseURL, viewport: { width: 1440, height: 900 } },
  webServer: {
    cwd: '..',
    command: 'pnpm exec vite preview --host 127.0.0.1 --port 4177 --strictPort',
    url: baseURL,
    reuseExistingServer: false,
  },
})
