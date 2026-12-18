import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // Vitest 会把公共资源的根路径当成本机绝对路径。
      '/favicon.svg?inline':
        fileURLToPath(new URL('./public/favicon.svg', import.meta.url)) +
        '?inline',
    },
  },
  test: {
    env: {
      VITE_SUPABASE_URL: 'https://p0.invalid',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_p0',
    },
    include: [
      'src/**/__SPEC__/**/*.test.{ts,tsx}',
      'tests/unit/**/*.test.{ts,tsx}',
    ],
    setupFiles: ['./tests/setup.ts'],
    maxWorkers: 4,
    restoreMocks: true,
    coverage: {
      provider: 'v8',
      thresholds: {
        'src/lib/data/read-cache.ts': { lines: 100, branches: 100 },
        'src/routes/policy.ts': { lines: 100, branches: 100 },
        'src/lib/supabase/ai/history-cache.ts': { lines: 100, branches: 100 },
        'src/lib/resume-import/organize.ts': { lines: 80, branches: 60 },
        'src/lib/data/option-pages.ts': { lines: 90, branches: 65 },
        'src/lib/diagnostics.ts': { lines: 80, branches: 65 },
        'src/features/resume-creation/hooks/use-creation-flow/profile.ts': {
          lines: 90,
          branches: 75,
        },
      },
      reporter: ['text-summary', 'html', 'json-summary'],
    },
  },
})
