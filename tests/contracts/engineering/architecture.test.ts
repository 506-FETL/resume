import { publicPaths } from './public-paths'
import assert from 'node:assert/strict'
import { test } from 'vitest'
import { existsSync } from 'node:fs'
import {
  workspaceSources,
  workspaceSourceChunk,
} from '../../../scripts/workspace/chunks'
import { ESLint } from 'eslint'
import {
  cycles,
  imports,
  readGraph,
  reachable,
  staticImports,
} from '../../../scripts/architecture/import-graph'
import { renderGuides } from '../../../src/guides/render'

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
    ['src/flows/resume/index.ts', "export * from '../../pages/share/store'"],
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
    ['src/flows/share/index.ts', "export * from '@/store/share'"],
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

const { files, edges, packages } = readGraph()
const graph = staticImports(edges)

test('仅实际运行的静态依赖形成同步加载环，能识别别名和目录入口', () => {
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

  const acyclic = staticImports([...refs, ...imports(c, "import './a'", paths)])

  assert.deepEqual(cycles(acyclic), [])
  assert.deepEqual([...reachable(acyclic, a)], [a, b])

  assert.deepEqual(
    cycles(staticImports([...refs, ...imports(b, "require('../a')", paths)])),
    [[a, b]],
  )
})

test('路由预加载与异步组件不能循环加载自身的入口', () => {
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

test('检查仓库的静态引用环', () => {
  assert.deepEqual(cycles(graph), [])
})

test('公开首页和指南静态渲染不能引入应用状态或编辑器', () => {
  for (const entry of ['src/home/index.tsx', 'src/guides/render.tsx']) {
    assert.ok(files.has(entry))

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

test('浏览器和服务端只有明确的跨运行环境入口', () => {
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

  const privateImports: string[] = []

  for (const { from, to, kind } of edges) {
    if (from.startsWith('src/') && !to.startsWith('src/') && !shared.has(to))
      privateImports.push([from, kind, to].join(' '))
    if (/^(?:api|server)\//.test(from) && to.startsWith('src/'))
      assert.ok(node.has(to), from + ' → ' + to)
    if (
      from.startsWith('supabase/functions/') &&
      !to.startsWith('supabase/functions/shared/') &&
      from.split('/')[2] !== to.split('/')[2]
    )
      privateImports.push([from, kind, to].join(' '))
  }

  assert.deepEqual(privateImports, [])

  const validator = 'supabase/functions/shared/submission/submission-file.ts'
  const experience = 'supabase/functions/experience-sources/storage/files.ts'

  assert.ok(
    edges.some(
      (e) =>
        e.from === experience && e.to === validator && e.kind === 'dynamic',
    ),
  )

  assert.ok(!reachable(graph, experience).has(validator))

  assert.ok(
    reachable(graph, 'supabase/functions/job-submissions/handler.ts').has(
      validator,
    ),
  )
})

test('岗位版规则供两端直接使用，解析响应不启动模型、编辑器或状态', () => {
  const rule = 'src/modules/resume/domain/variant/apply-changes.ts'

  for (const from of [
    'src/modules/resume/adapters/supabase/variants.ts',
    'src/modules/resume/adapters/indexeddb/variants.ts',
  ])
    assert.ok(graph.get(from)?.has(rule), from)

  for (const source of files) {
    if (!source.startsWith('src/modules/optimization/domain/variant/')) continue

    for (const file of reachable(graph, source))
      assert.doesNotMatch(
        file,
        /^src\/(components|hooks|store|flows|pages|app|lib\/transport|modules\/(?:model\/(?!contracts\/(?:parse-json|partial-json)\.ts$)|[^/]+\/adapters))\b/,
      )
  }

  const bad = edges.filter(
    ({ from, to }) =>
      /^src\/(lib|store)\//.test(from) &&
      /^src\/flows\/optimization\/components\/(jd-variant|ai-rewrite)\//.test(
        to,
      ),
  )

  assert.deepEqual(bad, [])
})

test('跟进规则、文档写入和评论锚点独立于页面、React 与状态管理', () => {
  const pure = [...files].filter((file) =>
    /^src\/modules\/(?:tracker\/domain\/|resume\/(?:application\/document|adapters\/automerge\/document\/operations)\/|review\/domain\/anchors\/document\.ts|collaboration\/adapters\/richtext\/extensions\/)/.test(
      file,
    ),
  )

  for (const name of [
    'tracker/domain/process/workflow',
    'resume/application/document/write-plan',
    'review/domain/anchors/document',
    'collaboration/adapters/richtext/extensions/image-upload',
  ])
    assert.ok(pure.includes('src/modules/' + name + '.ts'), name)

  const modules = new Set(pure.flatMap((entry) => [...reachable(graph, entry)]))

  for (const file of modules)
    assert.doesNotMatch(
      file,
      /^src\/(?:components|hooks|features|app|flows|pages|routes|store)\//,
    )

  assert.deepEqual(
    packages.filter(
      (e) =>
        modules.has(e.from) &&
        e.kind !== 'type' &&
        /^(?:react|react-dom|@tiptap\/react|zustand)(?:\/|$)/.test(e.to),
    ),
    [],
  )

  assert.deepEqual(
    edges.filter(
      ({ from, to }) =>
        (from.startsWith('src/store/tracker/') &&
          to.startsWith('src/flows/tracker/')) ||
        (from.startsWith('src/components/ui/sidebar/') &&
          to.startsWith('src/routes/')) ||
        (from.startsWith('src/modules/experience/adapters/') &&
          to.startsWith('src/flows/experience/library')) ||
        (from.startsWith('src/modules/collaboration/adapters/richtext') &&
          to.startsWith('src/components/tiptap-')),
    ),
    [],
  )
})

test('工作台分包映射中的源文件都存在，每个文件只有一个归属', () => {
  const seen = new Set<string>()

  for (const paths of Object.values(workspaceSources))
    for (const path of paths) {
      const file = 'src/' + path.split('?')[0]

      assert.ok(!seen.has(file), file)
      seen.add(file)

      assert.ok(
        ['.ts', '.tsx', '/index.ts', '/index.tsx'].some((suffix) =>
          files.has(file + suffix),
        ) ||
          (/\.(svg|css)$/.test(file) && existsSync(file)),
        file,
      )
    }
})

test('求职跟进加载骨架的共享界面与工作台同包，避免视图切换反向加载工作台', () => {
  const skeleton = 'src/app/page-skeletons/tracker.tsx'

  for (const file of graph.get(skeleton) ?? []) {
    if (!file.startsWith('src/flows/tracker/')) continue

    assert.equal(workspaceSourceChunk(file.slice(4)), 'workspace-ui', file)
  }
})

test('会话与工具模块不会隐式加载助手的注册入口', () => {
  for (const file of files) {
    if (
      !file.startsWith('src/modules/assistant/application/agent/') &&
      !file.startsWith('src/store/assistant/')
    )
      continue

    for (const registration of [
      'src/flows/assistant/tools/register.ts',
      'src/flows/assistant/tools/commands/index.ts',
    ])
      assert.ok(!reachable(graph, file).has(registration), file)
  }

  assert.ok(
    graph
      .get('src/flows/assistant/tools/register.ts')
      ?.has('src/flows/assistant/tools/commands/index.ts'),
  )
})

test('首屏路由准备只引用手机导航加载器，不能同步带入工作台分包', () => {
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
