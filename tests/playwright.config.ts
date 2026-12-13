import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4176'

export default defineConfig({
  testDir: '.',
  testMatch: ['p0', 'p1'].map(
    (suite) => '**/' + suite + '/browser/**/*.spec.ts',
  ),
  outputDir: './.cache/playwright',
  forbidOnly: !!process.env.CI,
  timeout: 60_000,
  use: {
    baseURL,
    browserName: 'chromium',
    launchOptions: {
      args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
    },
  },
  webServer: {
    cwd: '..',
    command: 'pnpm dev --host 127.0.0.1 --port 4176 --strictPort --mode test',
    url: baseURL,
    // 本地开发服务可能连接真实项目，测试必须独占端口。
    reuseExistingServer: false,
    env: {
      VITE_SUPABASE_URL: 'https://p0.invalid',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_p0',
    },
  },
})
