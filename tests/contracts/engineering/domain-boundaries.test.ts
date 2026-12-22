import { existsSync, readFileSync } from 'node:fs'
import { posix } from 'node:path'
import { expect, test } from 'vitest'
import {
  imports,
  readGraph,
  reachable,
  staticImports,
} from '../../../scripts/architecture/import-graph'
import {
  kernelCycles,
  kernelLeaks,
  violatesBoundary,
} from '../../../scripts/architecture/domain-boundaries'

const { files, edges, packages, unresolved } = readGraph()

test('依赖图覆盖运行环境，资源路径指向实际文件', () => {
  for (const root of [
    'src/modules/',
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

  for (const { from, to } of unresolved) {
    const [path] = to.split(/[?#]/)

    expect(path, from).toMatch(/\.(css|scss|svg|md|json)$/)

    const file = path.startsWith('@/')
      ? 'src/' + path.slice(2)
      : path.startsWith('/')
        ? 'public' + path
        : posix.join(posix.dirname(from), path)

    expect(existsSync(file), from + ' → ' + file).toBe(true)
  }
})

test('业务内核、状态和技术模块保持单向依赖，注册入口独立', () => {
  expect(edges.filter(violatesBoundary)).toEqual([])
  expect(kernelCycles(edges)).toEqual([])
  expect(kernelLeaks(files, edges, packages, unresolved)).toEqual([])

  const graph = staticImports(edges)

  for (const file of [
    'src/modules/assistant/skills/catalog.ts',
    'src/modules/template/domain/identity.ts',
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
    kernelCycles([
      { from: rule, to: 'src/modules/share/domain/a.ts', kind: 'static' },
      { from: 'src/modules/share/domain/b.ts', to: entry, kind: 'dynamic' },
    ]),
  ).toEqual([['share', 'tracker']])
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
