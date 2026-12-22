import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4176'

export default defineConfig({
  testDir: './browser',
  workers: 3,
  outputDir: './.cache/playwright',
  forbidOnly: !!process.env.CI,
  timeout: 60_000,
  use: {
    baseURL,
    serviceWorkers: 'block',
  },
  webServer: {
    cwd: '..',
    command: 'pnpm dev --host 127.0.0.1 --port 4176 --strictPort --mode test',
    url: baseURL,
    // 本地开发服务可能连接真实项目，测试必须独占端口。
    reuseExistingServer: false,
    env: {
      VITE_BRANDFETCH_CLIENT_ID: 'tracker-test',
      VITE_SUPABASE_URL: 'https://p0.invalid',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_p0',
    },
  },
})
