import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ESLint } from 'eslint'

const eslint = new ESLint()
const rule = 'architecture/page-boundaries'

async function inspect(filePath: string, source: string) {
  const [result] = await eslint.lintText(source, { filePath })

  assert.equal(result.fatalErrorCount, 0, source)

  assert.equal(
    result.messages.some((message) => message.ruleId === null),
    false,
    filePath,
  )

  return result.messages.filter((message) => message.ruleId === rule)
}

test('阻止共享层和其他页面直接引用页面私有模块，入口只能按需加载', async () => {
  const invalid = [
    ['src/routes/editor.ts', "import '@/pages/resume/editor'"],
    ['src/main.tsx', "export * from './pages/index'"],
    [
      'src/App.tsx',
      "const pages = import.meta.glob('/src/pages/**/*.tsx', { eager: true })",
    ],
    ['src/lib/example.ts', "import type { Job } from '@/pages/tracker/types'"],
    ['src/features/resume/index.ts', "export * from '../../pages/share/store'"],
    ['src/store/demo.ts', "export { state } from '@/pages/index/store'"],
    [
      'src/components/demo/index.tsx',
      "const load = () => import('../../pages/history')",
    ],
    ['src/utils/demo.ts', "type Job = import('@/pages/tracker/types').Job"],
    [
      'src/hooks/use-example.ts',
      "const files = import.meta.glob(['./*.ts', '/src/pages/*/*.mdx'])",
    ],
    ['src/home/index.tsx', "const page = require('@/pages/resume?raw')"],
    ['src/pages/share/store.ts', "import '../tracker/components'"],
    [
      'src/pages/assistant/index.tsx',
      'const load = () => import(`@/pages/resume/${name}`)',
    ],
  ]

  for (const [file, source] of invalid) {
    const messages = await inspect(file, source)

    assert.equal(messages.length, 1, source)
    assert.equal(messages[0].severity, 2)
  }
})

test('同页内部、共享模块、路由装配和普通路径均可正常使用', async () => {
  const valid = [
    ['src/pages/share/index.tsx', "import './store'"],
    ['src/pages/resume/editor/index.tsx', "import '@/pages/resume/types'"],
    [
      'src/pages/changelog/utils.ts',
      "const files = import.meta.glob('./content/*.mdx')",
    ],
    [
      'src/lib/example.ts',
      "import type { Job } from '@/features/tracker/types'",
    ],
    ['src/features/share/index.ts', "export * from '@/store/share'"],
    ['src/components/example.ts', "import '@/components/page-skeletons/share'"],
    ['src/routes/share.ts', "const load = () => import('@/pages/share')"],
    [
      'src/routes/updates.ts',
      "const files = import.meta.glob('/src/pages/changelog/content/*.mdx')",
    ],
    ['src/App.tsx', "const load = () => import('./pages/reset-password')"],
    ['src/lib/paths.ts', "export const path = '/pages/abc'"],
  ]

  for (const [file, source] of valid)
    assert.deepEqual(await inspect(file, source), [], source)
})
