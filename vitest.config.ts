import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { coverageConfigDefaults, defineConfig } from 'vitest/config'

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
      'server/**/__SPEC__/**/*.test.ts',
      'tests/{integration,contracts}/**/*.test.{ts,tsx}',
    ],
    setupFiles: ['./tests/setup.ts'],
    maxWorkers: 4,
    restoreMocks: true,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx,mjs}'],
      exclude: [
        ...coverageConfigDefaults.exclude,
        '**/__SPEC__/**',
        'tests/**',
        '**/*.d.ts',
        'src/pages/{assistant,tracker}/**',
      ],
      thresholds: {
        'src/lib/data/read-cache.ts': { lines: 100, branches: 100 },
        'src/routes/policy.ts': { lines: 100, branches: 100 },
        'src/modules/assistant/application/conversation-history.ts': {
          lines: 100,
          branches: 100,
        },
        'src/modules/import/application/organize.ts': {
          lines: 80,
          branches: 60,
        },
        'src/lib/data/option-pages.ts': { lines: 90, branches: 65 },
        'src/lib/diagnostics.ts': { lines: 80, branches: 65 },
        'src/modules/resume/flows/creation/hooks/use-creation-flow/profile.ts':
          {
            lines: 90,
            branches: 75,
          },
      },
      reporter: ['text-summary', 'html', 'json-summary', 'json'],
    },
  },
})
