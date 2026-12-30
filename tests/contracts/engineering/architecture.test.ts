import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { posix } from 'node:path'
import { ESLint } from 'eslint'
import { test } from 'vitest'
import {
  workspaceSourceChunk,
  workspaceGroups,
} from '../../../scripts/workspace/chunk-sources'
import {
  cycles,
  imports,
  readGraph,
  reachable,
  staticImports,
} from '../../../scripts/architecture/import-graph'
import { renderGuides } from '../../../src/guides/render'
import { publicPaths } from './public-paths'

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
    ['src/routes/resume/editor/entry.ts', "import '@/pages/resume/editor'"],
    ['src/main.tsx', "export * from './pages/index'"],
    [
      'src/App.tsx',
      "const pages = import.meta.glob('/src/pages/**/*.tsx', { eager: true })",
    ],
    ['src/lib/example.ts', "import type { Job } from '@/pages/tracker/types'"],
    ['src/modules/resume/index.ts', "export * from '../../pages/share/store'"],
    ['src/modules/share/ui/test.ts', "import '@/store/user'"],
    [
      'src/modules/share/components/panel.tsx',
      "const load = () => import('../../../app/dialog')",
    ],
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
      "import type { Job } from '@/modules/tracker/contracts/jobs'",
    ],
    ['src/modules/share/index.ts', "export * from '@/modules/share/store'"],
    ['src/components/example.ts', "import '@/components/ui/button'"],
    [
      'src/routes/share/manage.ts',
      "const load = () => import('@/pages/share')",
    ],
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

const { files, edges, unresolved } = readGraph()
const graph = staticImports(edges)

test('依赖图覆盖全部运行环境，动态和静态资源路径指向实际文件，API 配置不泄露私密环境变量', () => {
  for (const root of [
    'src/modules/',
    'src/app/',
    'server/',
    'api/',
    'supabase/functions/',
  ])
    assert.ok(
      [...files].some((file) => file.startsWith(root)),
      root,
    )

  const consumers: string[] = []
  const generated = 'build/experience-file-view-config.json'

  const runtime = unresolved.filter(({ to }) => to.startsWith('<computed>:'))

  assert.deepEqual(runtime, [
    {
      from: 'src/lib/loading/load-component.ts',
      kind: 'dynamic',
      to: '<computed>:failedUrl.href',
    },
  ])

  for (const { from, to } of unresolved) {
    if (to.startsWith('<computed>:')) continue

    const [path] = to.split(/[?#]/)

    assert.match(path, /\.(css|scss|svg|md|json)$/, from)

    const file = path.startsWith('@/')
      ? 'src/' + path.slice(2)
      : path.startsWith('/')
        ? 'public' + path
        : posix.join(posix.dirname(from), path)

    if (file === generated) consumers.push(from)
    else assert.ok(existsSync(file), from + ' → ' + file)
  }

  assert.deepEqual(consumers.sort(), [
    'api/experience-file-view.mjs',
    'api/workspace-start.ts',
  ])

  const cwd = mkdtempSync(posix.join(tmpdir(), 'api-config-'))

  try {
    execFileSync(
      process.execPath,
      [posix.resolve('scripts/deployment/build-file-view-config.mjs')],
      {
        cwd,
        env: {
          VITE_SUPABASE_URL: 'https://fixture.invalid',
          VITE_SUPABASE_PUBLISHABLE_KEY: 'public',
          VITE_PRIVATE: 'excluded',
        },
      },
    )

    assert.deepEqual(
      JSON.parse(readFileSync(posix.join(cwd, generated), 'utf8')),
      {
        VITE_SUPABASE_URL: 'https://fixture.invalid',
        VITE_SUPABASE_PUBLISHABLE_KEY: 'public',
        VITE_EXPERIENCE_SOURCES_FUNCTION_REGION: null,
        VITE_SUPABASE_FUNCTION_REGION: null,
      },
    )
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})

test('无静态引用环，路由与页面之间无运行时循环加载', () => {
  const a = 'src/a.ts',
    b = 'src/b/index.ts',
    c = 'src/c.ts'

  const paths = new Set([a, b, c])

  const refs = imports(
    a,
    "export * from '@/b'; import type { C } from './c'; import('./c?raw')",
    paths,
  )

  assert.deepEqual(
    refs.map((item) => item.kind),
    ['static', 'type', 'dynamic'],
  )

  assert.deepEqual(
    cycles(staticImports([...refs, ...imports(b, "require('../a')", paths)])),
    [[a, b]],
  )

  assert.deepEqual(cycles(graph), [])

  const runtime = staticImports(
    edges
      .filter(({ kind }) => kind !== 'type')
      .map((edge) => ({ ...edge, kind: 'static' as const })),
  )

  const groups = cycles(runtime).filter((group) =>
    group.some((file) => /^src\/(routes|pages)\//.test(file)),
  )

  assert.deepEqual(groups, [])
})

test('公开首页和指南静态渲染不能引入应用状态、业务模块或编辑器', () => {
  for (const entry of ['src/home/index.tsx', 'src/guides/render.tsx']) {
    assert.ok(files.has(entry))

    assert.ok(
      !reachable(graph, entry).has('src/lib/data/query-client.ts'),
      entry,
    )

    const leaks = [...reachable(graph, entry)].filter((name) =>
      /^src\/(pages|store|routes|features|flows|app|modules|components|lib\/transport)\//.test(
        name,
      ),
    )

    assert.deepEqual(leaks, [])
  }
})

test('公开页与原有站点地图逐项匹配，增强入口可独立加载', () => {
  const pages = renderGuides('https://example.org/')

  assert.deepEqual(['/', ...pages.map((page) => page.path)].sort(), publicPaths)

  const scripts = new Set<string>()

  for (const { head } of pages) {
    for (const [, url] of head.matchAll(/<script type="module" src="([^"]+)"/g))
      scripts.add(url.slice(1))
  }

  assert.equal(scripts.size, 5)

  for (const file of scripts) {
    assert.ok(files.has(file), file)
    assert.ok(!reachable(graph, 'src/guides/render.tsx').has(file), file)

    for (const dep of reachable(graph, file))
      assert.match(
        dep,
        /^src\/(guides|modules\/optimization\/domain\/checks)\//,
      )
  }
})

test('浏览器和服务端只通过显式白名单跨运行环境共享，Edge 函数之间不互引私有实现', () => {
  const shared = new Set(
    [
      'model-timeout',
      'experience-file-formats',
      'experience-source-contract',
      'resume-comment-core',
      'resume-import-contract',
      'resume-share-redaction',
    ].map((name) => 'supabase/functions/shared/' + name + '.ts'),
  )

  const node = new Set([
    'src/modules/experience/contracts/office-format.mjs',
    'src/modules/workspace/contracts/dashboard-query.ts',
  ])

  const violations: string[] = []

  for (const { from, to, kind } of edges) {
    if (from.startsWith('src/') && !to.startsWith('src/') && !shared.has(to))
      violations.push([from, kind, to].join(' '))
    if (/^(?:api|server)\//.test(from) && to.startsWith('src/'))
      assert.ok(node.has(to), from + ' → ' + to)
    if (
      from.startsWith('supabase/functions/') &&
      !to.startsWith('supabase/functions/shared/') &&
      from.split('/')[2] !== to.split('/')[2]
    )
      violations.push([from, kind, to].join(' '))
  }

  assert.deepEqual(violations, [])
})

test('工作台分包目录规则有实际调用，首屏入口不带入工作台和移动抽屉分包', () => {
  const sources = [...files]
    .filter((file) => file.startsWith('src/') && !file.includes('__SPEC__'))
    .map((file) => file.slice(4).replace(/(?:\/index)?\.tsx?$/, ''))

  for (const [name, patterns] of Object.entries(workspaceGroups))
    for (const pattern of patterns)
      assert.ok(
        sources.some(
          (file) => pattern.test(file) && workspaceSourceChunk(file) === name,
        ),
        name + ' ' + pattern,
      )

  const entry = 'src/main.tsx'
  const loader = 'src/components/ui/sidebar/mobile-sidebar/load.ts'
  const drawer = 'src/components/ui/sidebar/mobile-sidebar/index.tsx'
  const initial = reachable(graph, entry)

  assert.ok(initial.has(loader))
  assert.ok(!initial.has(drawer))
  assert.equal(workspaceSourceChunk(drawer.slice(4)), 'drawer')

  assert.deepEqual(
    [...initial].filter(
      (file) => workspaceSourceChunk(file.slice(4)) === 'workspace-ui',
    ),
    [],
  )
})

test('存在构建产物时，公开入口闭包不引入工作台查询、编辑器或 WASM，浏览器产物不泄露服务端凭据', () => {
  const manifestPath = 'dist/.vite/manifest.json'

  if (!existsSync(manifestPath)) return

  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<
    string,
    { file: string; imports?: string[]; dynamicImports?: string[] }
  >

  const collectStaticClosure = (key: string) => {
    const visited = new Set<string>()
    const queue = [key]

    while (queue.length > 0) {
      const current = queue.shift()!

      if (visited.has(current)) continue

      visited.add(current)

      const entry = manifest[current]

      if (!entry) continue

      for (const next of entry.imports ?? []) queue.push(next)
    }

    return [...visited]
  }

  for (const publicKey of Object.keys(manifest).filter(
    (key) =>
      key === 'index.html' ||
      key === 'src/home/index.tsx' ||
      key.startsWith('src/guides/'),
  )) {
    const closure = collectStaticClosure(publicKey)

    const bad = closure.filter((k) =>
      /automerge|tiptap|yjs|pdfjs|workspace-app|query-cache/i.test(k),
    )

    assert.deepEqual(bad, [], publicKey)
  }

  for (const guestEntry of [
    'src/workspace-app.tsx',
    'src/pages/index/components/workspace-page/index.tsx',
    'src/pages/resume/components/library-page/index.tsx',
    'src/pages/resume/components/resume-card/index.tsx',
  ]) {
    assert.ok(manifest[guestEntry], guestEntry)

    assert.deepEqual(
      collectStaticClosure(guestEntry).filter((key) =>
        key.includes('query-cache'),
      ),
      [],
      guestEntry,
    )
  }

  for (const entry of Object.values(manifest)) {
    if (!entry.file.endsWith('.js')) continue

    const assetPath = posix.join('dist', entry.file)

    if (!existsSync(assetPath)) continue

    const code = readFileSync(assetPath, 'utf8')

    assert.equal(code.includes('SUPABASE_SERVICE_ROLE_KEY'), false, entry.file)
  }
})
