import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import {
  existsSync,
  readdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from 'node:fs'
import { posix } from 'node:path'
import { expect, test } from 'vitest'
import {
  imports,
  readGraph,
  reachable,
  staticImports,
} from '../../../scripts/architecture/import-graph'
import {
  moduleCycles,
  privatePaths,
  kernelLeaks,
  violatesBoundary,
} from '../../../scripts/architecture/domain-boundaries'

import {
  relationConsumers,
  resumeRelations,
  unapprovedExports,
  compareAccess,
  controlled,
  exposesStorageDetails,
} from '../../../scripts/architecture/public-access'
import { hostViolations } from '../../../scripts/architecture/host-access'

const { files, edges, packages, unresolved, access } = readGraph()

test('依赖图覆盖运行环境，资源路径指向实际文件', () => {
  for (const root of [
    'src/modules/',
    'src/composition/',
    'src/flows/',
    'src/app/',
    'server/',
    'api/',
    'supabase/functions/',
  ])
    expect(
      [...files].some((file) => file.startsWith(root)),
      root,
    ).toBe(true)

  const consumers: string[] = []
  const generated = 'build/experience-file-view-config.json'

  const runtime = unresolved.filter(({ to }) => to.startsWith('<computed>:'))

  // 仅生产分包失败后的同源 URL 重试依赖运行时地址，首次加载仍可静态解析。
  expect(runtime).toEqual([
    {
      from: 'src/lib/loading/load-component.ts',
      kind: 'dynamic',
      to: '<computed>:failedUrl.href',
    },
  ])

  for (const { from, to } of unresolved) {
    if (to.startsWith('<computed>:')) continue

    const [path] = to.split(/[?#]/)

    expect(path, from).toMatch(/\.(css|scss|svg|md|json)$/)

    const file = path.startsWith('@/')
      ? 'src/' + path.slice(2)
      : path.startsWith('/')
        ? 'public' + path
        : posix.join(posix.dirname(from), path)

    if (file === generated) consumers.push(from)
    else expect(existsSync(file), from + ' → ' + file).toBe(true)
  }

  expect(consumers.sort()).toEqual([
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

    expect(
      JSON.parse(readFileSync(posix.join(cwd, generated), 'utf8')),
    ).toEqual({
      VITE_SUPABASE_URL: 'https://fixture.invalid',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'public',
      VITE_EXPERIENCE_SOURCES_FUNCTION_REGION: null,
      VITE_SUPABASE_FUNCTION_REGION: null,
    })
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})

test('业务内核、状态和技术模块保持单向依赖，注册入口独立', () => {
  expect(edges.filter(violatesBoundary)).toEqual([])
  expect(privatePaths(edges)).toEqual([])
  expect(access.filter(unapprovedExports)).toEqual([])
  expect(relationConsumers(access)).toEqual(resumeRelations)
  expect(moduleCycles(edges)).toEqual([])
  expect(moduleCycles(edges, 'runtime')).toEqual([])
  expect(kernelLeaks(files, edges, packages, unresolved)).toEqual([])

  const graph = staticImports(edges)

  for (const file of [
    'src/modules/assistant/skills/catalog.ts',
    'src/modules/template/contracts/identity.ts',
    'src/modules/optimization/domain/variant/parse-response.ts',
    'src/flows/workspace/start/transport.ts',
  ]) {
    expect(files.has(file), file).toBe(true)

    for (const item of reachable(graph, file))
      expect(item).not.toMatch(
        /^src\/(?:pages|store|components|app|flows\/assistant\/tools|modules\/[^/]+\/(?:adapters|ui))\//,
      )
  }
})

test('规则识别别名、转导出、类型、查询串和动态引用，允许传入命令契约', () => {
  const rule = 'src/modules/tracker/domain/rule.ts'
  const entry = 'src/modules/tracker/domain/index.ts'
  const target = 'src/store/user.ts'
  const command = 'src/modules/tracker/contracts/commands.ts'
  const share = 'src/modules/share/adapters/publication.ts'
  const api = 'src/modules/review/adapters/api/client.ts'

  expect(
    violatesBoundary({
      from: 'src/pages/index/queries.ts',
      to: 'src/lib/transport/supabase/client.ts',
      kind: 'dynamic',
    }),
  ).toBe(true)

  const fixture = new Set([rule, entry, target, command, share, api])

  const references = (from: string, source: string) =>
    imports(from, source, fixture)

  const indirect = [
    ...references(rule, "import '.'"),
    ...references(entry, "export * from '@/store/user'"),
  ]

  expect(kernelLeaks(fixture, indirect, [], [])).toContain(
    [rule, entry, target].join(' → '),
  )

  for (const [file, source] of [
    [rule, "import type {Account} from '@/store/user'"],
    [share, "import('../../review/adapters/api/client?raw')"],
    [share, "require('@/modules/review/adapters/api/client')"],
    [entry, "export { default } from '/src/store/user'"],
  ]) {
    expect(references(file, source).filter(violatesBoundary)).toHaveLength(1)
  }

  const valid = references(
    rule,
    "import type {JobFieldsPatch} from '../contracts/commands'",
  )

  expect(valid).toEqual([{ from: rule, to: command, kind: 'type' }])
  expect(valid.filter(violatesBoundary)).toEqual([])
  expect(kernelLeaks(fixture, valid, [], [])).toEqual([])

  for (const to of ['react', 'zustand', './font.css']) {
    expect(
      kernelLeaks(
        fixture,
        indirect.slice(0, 1),
        [],
        [{ from: entry, to, kind: 'static' }],
      ),
    ).toContain([rule, entry, to].join(' → '))
  }

  expect(
    moduleCycles([
      { from: rule, to: 'src/modules/share/domain/a.ts', kind: 'static' },
      { from: 'src/modules/share/domain/b.ts', to: entry, kind: 'dynamic' },
    ]),
  ).toEqual([['share', 'tracker']])
})

test('创建流程可使用简历契约，简历适配器不能反向依赖创建流程的类型', () => {
  expect(moduleCycles(edges, 'all')).toEqual([])

  const reverse = [
    {
      from: 'src/modules/creation/contracts/command.ts',
      to: 'src/modules/resume/contracts/schema/persisted.ts',
      kind: 'type',
    },
    {
      from: 'src/modules/resume/adapters/write.ts',
      to: 'src/modules/creation/contracts/command.ts',
      kind: 'type',
    },
  ] as const

  expect(moduleCycles([...reverse], 'runtime')).toEqual([])
  expect(moduleCycles([...reverse], 'all')).toEqual([['creation', 'resume']])
})

test('规则和数据契约的时钟、标识与宿主环境由外部提供，动态文件范围明确', () => {
  const patterns: string[] = []

  for (const file of files) {
    const source = readFileSync(file, 'utf8')

    if (/^src\/modules\/[^/]+\/(?:contracts|domain)\//.test(file))
      expect(source, file).not.toMatch(
        /\b(?:Date\.now|crypto\.randomUUID|Math\.random)\(|\bnew Date\(\)|\b(?:window|document|localStorage|indexedDB|sessionStorage)\s*\.[a-zA-Z_$][\w$]*\(/,
      )
    if (source.includes('import.meta.glob')) patterns.push(file)
  }

  expect(patterns.sort()).toEqual([
    'src/pages/changelog/utils.ts',
    'src/routes/updates/changelog-release.ts',
  ])
})

test('跨域和宿主使用的公开能力按导出名、来源、执行环境与加载方式复核', () => {
  const directory = 'scripts/architecture/capabilities/'

  const allowed = readdirSync(directory, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.tsv'))
    .flatMap((name) => {
      const entries = readFileSync(directory + name, 'utf8')
        .trim()
        .split('\n')
        .slice(1)

      for (const line of entries) {
        const [provider] = line.split('\t')
        const [, area, owner, layer] = provider.split('/')

        const kind =
          area === 'composition'
            ? 'consumers/'
            : layer === 'adapters'
              ? 'bindings/'
              : ''

        expect(name).toBe(kind + owner + '.tsv')
      }

      return entries
    })

  expect(allowed.length).toBe(new Set(allowed).size)

  expect(
    access
      .filter(controlled)
      .filter((item) => item.symbols.some((s) => s.includes('*'))),
  ).toEqual([])

  expect(access.filter(exposesStorageDetails)).toEqual([])
  expect(compareAccess(allowed, access)).toEqual({ added: [], unused: [] })

  expect(
    hostViolations(
      new Map(
        [...files]
          .filter(
            (path) =>
              path.startsWith('src/modules/') ||
              path.startsWith('src/composition/'),
          )
          .map((path) => [path, readFileSync(path, 'utf8')]),
      ),
    ),
  ).toEqual([])
})

test('应用层不读取宿主全局变量，适配器不在导入时订阅或越权写表', () => {
  const rule = 'src/modules/a/application/rule.ts'
  const adapter = 'src/modules/a/adapters/resource.ts'

  for (const [file, code] of [
    [rule, 'export function path(){return window.location.origin}'],
    [rule, 'const id=crypto.randomUUID()'],
    [rule, 'const now=Date.now()'],
    [adapter, 'const unregister=client.auth.onAuthStateChange(callback)'],
    [adapter, 'window.addEventListener("storage",read)'],
    [adapter, "db.from('resume_config').update(fields)"],
    [adapter, "db.from('resume_config_versions').select('id')"],
    [adapter, "const open=db['from']('automerge_documents')"],
    [rule, "import.meta.glob('./adapters/*')"],
    [adapter, 'const load=(path)=>import(path)'],
  ])
    expect(
      hostViolations(new Map([[file, code]])).length,
      code,
    ).toBeGreaterThan(0)

  expect(
    hostViolations(
      new Map([
        [
          rule,
          "function pick(window:string){return window.indexOf('foo')} const view={document:1}; view.document",
        ],
        [
          adapter,
          'export function connect(){return source.subscribe(listener)}',
        ],
      ]),
    ),
  ).toEqual([])
})

test('简历卡片只加载读侧，历史摘要计算独立于会话和远端查询', () => {
  const graph = staticImports(edges)

  const card = reachable(
    graph,
    'src/pages/resume/components/resume-card/index.tsx',
  )

  const digest = reachable(graph, 'src/pages/history/utils/versions.ts')

  expect(card).toContain('src/modules/resume/adapters/indexeddb/queries.ts')

  expect(card).not.toContain(
    'src/modules/resume/adapters/indexeddb/storage/backup.ts',
  )

  expect(card).not.toContain(
    'src/modules/resume/adapters/indexeddb/mutations.ts',
  )

  expect(card).not.toContain(
    'src/modules/resume/contracts/schema/form/index.ts',
  )

  expect(digest).toContain(
    'src/modules/resume/adapters/history/snapshot-hash.ts',
  )

  expect(digest).not.toContain('src/lib/transport/supabase/client.ts')
})

test('同一调用点不能混用静态与动态入口，文本提取和分享管理按需加载', () => {
  const graph = staticImports(edges)

  for (const [caller, target] of [
    [
      'src/flows/experience/upload/persist.ts',
      'src/modules/experience/domain/extract-text.ts',
    ],
    [
      'src/flows/share/store.ts',
      'src/modules/share/adapters/supabase/owner-actions.ts',
    ],
  ]) {
    expect(files.has(target)).toBe(true)
    expect(reachable(graph, caller)).not.toContain(target)
  }

  for (const { from, to, kind } of access)
    if (kind === 'dynamic' && to.startsWith('src/composition/'))
      expect(graph.get(from)?.has(to), from + ' → ' + to).not.toBe(true)
})

test('文档、模板、准备记录和资料读取不经由无关的写入或存储实现', () => {
  const graph = staticImports(edges)

  for (const [entry, blocked] of [
    [
      'src/composition/resume/document/open.ts',
      'src/modules/resume/adapters/indexeddb/storage/backup.ts',
    ],
    [
      'src/composition/resume/document/open.ts',
      'src/modules/resume/adapters/indexeddb/mutations.ts',
    ],
    [
      'src/composition/resume/content/cloud-reads.ts',
      'src/modules/resume/adapters/supabase/variant-parent.ts',
    ],
    [
      'src/composition/resume/catalog/sync.ts',
      'src/modules/resume/adapters/supabase/form.ts',
    ],
    [
      'src/modules/template/domain/resource-budget.ts',
      'src/modules/template/adapters/source/resources/cache.ts',
    ],
    [
      'src/composition/experience/sources.ts',
      'src/modules/experience/adapters/remote/save.ts',
    ],
    [
      'src/composition/optimization/preparation.ts',
      'src/modules/optimization/application/evidence.ts',
    ],
  ]) {
    expect(files.has(entry), entry).toBe(true)
    expect(files.has(blocked), blocked).toBe(true)
    expect(reachable(graph, entry), entry).not.toContain(blocked)
  }
})
