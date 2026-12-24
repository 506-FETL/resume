import {
  describeBoundaries,
  describeHosts,
  describeEntry,
} from '../../../scripts/architecture/cohesion'
import { expect, test } from 'vitest'
import {
  imports,
  type Dependency,
} from '../../../scripts/architecture/import-graph'
import {
  moduleCycles,
  kernelLeaks,
  privatePaths,
  violatesBoundary,
} from '../../../scripts/architecture/domain-boundaries'
import {
  compareAccess,
  unapprovedExports,
  accessKey,
  exposesStorageDetails,
  type Access,
} from '../../../scripts/architecture/public-access'

import { hostViolations } from '../../../scripts/architecture/host-access'

const caller = 'src/modules/optimization/adapters/reports.ts'
const adapter = 'src/modules/resume/adapters/cloud/rows.ts'
const business = 'src/modules/resume/domain/revision.ts'
const query = 'src/modules/resume/application/read.ts'
const contract = 'src/modules/resume/contracts/revision.ts'
const port = 'src/composition/resume/revision.ts'
const foreignPort = 'src/composition/optimization/report.ts'
const page = 'src/pages/resume/index.tsx'
const store = 'src/store/resume/current.ts'

function scan(from: string, source: string) {
  const access: Access[] = []

  imports(
    from,
    source,
    new Set([
      caller,
      adapter,
      business,
      query,
      contract,
      port,
      foreignPort,
      page,
      store,
    ]),
    [],
    [],
    access,
  )

  expect(access).toHaveLength(1)

  return access
}

test.each([
  [caller, "import {read} from '@/modules/resume/adapters/cloud/rows'"],
  [caller, "import type {Revision} from '@/modules/resume/domain/revision'"],
  [caller, "export {fetch} from '@/modules/resume/application/read'"],
  [caller, "const {read}= await import('@/composition/resume/revision')"],
  [contract, "export {read} from '../adapters/cloud/rows'"],
  [page, "import type {Row} from '@/modules/resume/adapters/cloud/rows'"],
  [store, "const x=require('/src/modules/resume/adapters/cloud/rows')"],
  [foreignPort, "export {read} from '@/modules/resume/adapters/cloud/rows'"],
  [
    foreignPort,
    "export type {Revision} from '@/modules/resume/domain/revision'",
  ],
  [port, "import {state} from '@/store/resume/current'"],
])('登记不能豁免私有依赖 %s → %s', (from, source) => {
  const [edge] = scan(from, source)

  expect(violatesBoundary(edge)).toBe(true)
})

test('允许通过公开契约、所属装配和指定的具名查询协作', () => {
  const edges = [
    ...scan(
      caller,
      "import type {Revision} from '@/modules/resume/contracts/revision'",
    ),
    ...scan(port, "export {read} from '@/modules/resume/adapters/cloud/rows'"),
    ...scan(
      page,
      "const {read: query}=await import('@/composition/resume/revision')",
    ),
    ...scan(foreignPort, "import {read} from '@/composition/resume/revision'"),
  ]

  expect(edges.filter(violatesBoundary)).toEqual([])

  const grants = edges.map(accessKey)

  expect(compareAccess(grants, edges)).toEqual({ added: [], unused: [] })

  const changed = scan(
    page,
    "const {write}=await import('@/composition/resume/revision')",
  )

  expect(compareAccess(grants, [...edges.slice(0, 2), ...changed])).toEqual({
    added: changed.map(accessKey),
    unused: grants.slice(2),
  })
})

test('对外只允许按用途读取，改别名或只暴露类型也不能开放表与游标', () => {
  for (const source of [
    "export {readOwnedResumeRow as read} from '@/modules/resume/adapters/cloud/rows'",
    "import type {ResumeDB as Schema} from '@/modules/resume/adapters/cloud/rows'",
    "const {openResumeRead: open} = await import('@/modules/resume/adapters/cloud/rows')",
  ])
    expect(scan(port, source).filter(exposesStorageDetails)).toHaveLength(1)
})

test('动态导入不能把 Promise 的 catch 和 finally 当成具体授权', () => {
  for (const method of ['catch', 'finally']) {
    const [access] = scan(
      page,
      `const module=import('@/composition/resume/revision').${method}(()=>{})`,
    )

    expect(access.symbols).toEqual(['*'])
  }
})

test('跨域装配也不能反向依赖使用本域契约的上游', () => {
  const edges = [
    ...scan(
      caller,
      "import type {Revision} from '@/modules/resume/contracts/revision'",
    ),
    ...scan(
      port,
      "const {report} = await import('@/composition/optimization/report')",
    ),
  ]

  expect(moduleCycles(edges, 'runtime')).toEqual([])
  expect(moduleCycles(edges, 'all')).toEqual([['optimization', 'resume']])
})

test('宿主桥接的已登记访问仍需核对调用方所属领域', () => {
  const via = 'src/bridge.ts'

  for (const kind of ['static', 'dynamic', 'type'] as const) {
    const first = { from: caller, to: via, kind }
    const next = { from: via, kind }

    expect(privatePaths([first, { ...next, to: contract }])).toEqual([])

    for (const to of [adapter, business, query, port])
      expect(privatePaths([first, { ...next, to }])).toEqual([
        [caller, via, to].join(' → '),
      ])
  }
})

test('宿主不能使用运行时路径越过静态授权', () => {
  for (const code of [
    "import('./' + name)",
    'require(path)',
    'import(`@/modules/resume/${name}`)',
  ]) {
    const missing: Dependency[] = []

    imports(page, code, new Set(), [], missing)
    expect(missing).toHaveLength(1)
    expect(missing[0].to).toMatch(/^<computed>:/)
  }
})

test('契约同域转导出也要明确列出符号', () => {
  const from = 'src/modules/resume/contracts/index.ts'
  const all = scan(from, "export * from './revision'")
  const named = scan(from, "export type {Revision} from './revision'")

  expect(all.filter(unapprovedExports)).toHaveLength(1)
  expect(named.filter(unapprovedExports)).toEqual([])
})

test('外域关联查询不能拼接简历表私有列', () => {
  for (const code of [
    "db.from('company').select('resume:resume_config!fk(*)')",
    "db.from('resume_shares').select(`id,version:resume_config_versions(${field})`)",
  ])
    expect(hostViolations(new Map([[caller, code]]))).toHaveLength(1)
})

test('具名导出本地符号无需解析外部路径', () => {
  const missing: Dependency[] = []

  imports(page, 'const a = 1; export { a }', new Set(), [], missing)
  expect(missing).toEqual([])
})

test('装配查询不授予写入、转导出、类型深引或其他消费者访问权', () => {
  const from = 'src/composition/b/read.ts'
  const to = 'src/modules/b/adapters/queries.ts'
  const fixture = new Set([from, to])

  function scan(code: string) {
    const result: Access[] = []

    imports(from, code, fixture, [], [], result)

    return result
  }

  const allowed = scan(
    "import {list as read,type Row} from '@/modules/b/adapters/queries'",
  ).map(accessKey)

  expect(
    compareAccess(
      allowed,
      scan("import {type Row, list} from '@/modules/b/adapters/queries'"),
    ),
  ).toEqual({ added: [], unused: [] })

  for (const source of [
    "import {list,Row} from '@/modules/b/adapters/queries'",
    "import {write as list,type Row} from '@/modules/b/adapters/queries'",
    "export {list,type Row} from '@/modules/b/adapters/queries'",
    "const {list}=await import('@/modules/b/adapters/queries')",
    "type X = import('@/modules/b/adapters/queries').Private",
  ])
    expect(compareAccess(allowed, scan(source)).added, source).toHaveLength(1)

  expect(
    violatesBoundary({
      from: 'src/store/a.ts',
      to: 'src/store/b/helper.ts',
      kind: 'type',
    }),
  ).toBe(true)

  expect(
    violatesBoundary({
      from: 'src/modules/b/contracts/data.ts',
      to: 'src/modules/b/domain/rule.ts',
      kind: 'type',
    }),
  ).toBe(true)

  const first = 'src/modules/a/contracts/task.ts'

  expect(
    moduleCycles(
      [
        { from: first, to, kind: 'static' },
        { from: to, to: first, kind: 'dynamic' },
      ],
      'runtime',
    ),
  ).toEqual([['a', 'b']])

  const rule = 'src/modules/b/application/command.ts'

  expect(
    kernelLeaks(
      new Set([rule]),
      [],
      [{ from: rule, to: 'react', kind: 'type' }],
      [],
    ),
  ).toHaveLength(1)
})

test('装配使用其他装配或公开契约时不再给它们建立转导出别名', () => {
  const passes = scan(
    foreignPort,
    "export {read as fetch} from '@/composition/resume/revision'",
  )

  const types = scan(
    port,
    "export type {Revision} from '@/modules/resume/contracts/revision'",
  )

  const imports = scan(
    foreignPort,
    "import {read as fetch} from '@/composition/resume/revision'",
  )

  expect(passes.filter(unapprovedExports)).toHaveLength(1)
  expect(types.filter(unapprovedExports)).toHaveLength(1)
  expect(imports.filter(unapprovedExports)).toEqual([])
})

test('复审按消费符号、来源和加载方式识别转导，独立于文件长度', () => {
  const alias =
    "export {read as get, remove} from '@/modules/resume/adapters/cloud/rows'"

  const access = [
    ...scan(port, alias),
    ...scan(page, "import {get as load} from '@/composition/resume/revision'"),
    ...scan(
      foreignPort,
      "const {get}=await import('@/composition/resume/revision')",
    ),
  ]

  const summary = describeEntry(port, alias, access)

  expect(summary).toMatchObject({
    forwardingOnly: true,
    consumers: 2,
    externalDomains: ['optimization'],
    loading: ['dynamic', 'static'],
    used: ['get'],
    unusedForwards: ['remove'],
    runtimeSources: [adapter],
  })

  expect(describeEntry(port, '\n'.repeat(900) + alias, access)).toEqual(summary)

  expect(
    describeEntry(port, alias + '\nexport const period = 2', access)
      .forwardingOnly,
  ).toBe(false)
})

test('授权只在同一功能或同一领域层内复用完全匹配的公开类型', () => {
  const code =
    "import type {Revision} from '@/modules/resume/contracts/revision'"

  const grants = scan(page, code).map(accessKey)
  const card = 'src/pages/resume/components/card.tsx'
  const moved = scan(card, code.replace('Revision', 'Revision as Version'))

  expect(compareAccess(grants, moved)).toEqual({ added: [], unused: [] })
  expect(compareAccess(grants, [])).toEqual({ added: [], unused: grants })

  for (const from of [
    'src/pages/index/index.tsx',
    store,
    caller,
    foreignPort,
    'src/flows/resume/start.ts',
  ]) {
    expect(compareAccess(grants, scan(from, code)).added, from).toHaveLength(1)
  }

  const domain = 'src/modules/optimization/domain/'
  const rules = scan(domain + 'score.ts', code).map(accessKey)

  expect(scan(domain + 'grade.ts', code).map(accessKey)).toEqual(rules)

  expect(
    scan(domain.replace('/domain/', '/application/') + 'grade.ts', code).map(
      accessKey,
    ),
  ).not.toEqual(rules)

  for (const from of [caller, foreignPort]) {
    expect(scan(from, code).map(accessKey)).not.toEqual(
      scan(from + 'x', code).map(accessKey),
    )
  }

  for (const statement of [
    'import {type Revision}',
    'import {Revision}',
    'import {type Revision, read}',
    'import type {Revision, Row}',
    'import type * as Types',
    'export type {Revision}',
  ]) {
    const edges = scan(
      card,
      statement + " from '@/modules/resume/contracts/revision'",
    )

    expect(compareAccess(grants, edges).added, statement).toHaveLength(1)

    if (statement === 'import {type Revision}')
      expect(edges[0].kind).toBe('static')
  }

  expect(
    compareAccess(
      grants,
      scan(
        card,
        "const {Revision}=await import('@/modules/resume/contracts/revision')",
      ),
    ).added,
  ).toHaveLength(1)
})

test('复审同时列出宿主转导、无图内消费者的构建入口和多域宿主', () => {
  const ssr = 'src/guides/entries.ts'

  const sources = new Map([
    [page, "export {read} from '@/composition/resume/revision'"],
    [ssr, "export * from './render'"],
    [store, 'export const state = 1'],
  ])

  const access = [
    ...scan(page, sources.get(page)!),
    ...scan(page, "import {score} from '@/composition/optimization/report'"),
    ...scan(
      store,
      "import type {Revision} from '@/modules/resume/contracts/revision'",
    ),
    ...scan(store, "import {score} from '@/composition/optimization/report'"),
  ]

  const entries = describeBoundaries(
    sources.keys(),
    access,
    (file) => sources.get(file)!,
  )

  expect(entries.map((entry) => entry.file).sort()).toEqual([ssr, page])

  expect(entries.find((entry) => entry.file === ssr)).toMatchObject({
    consumers: 0,
    forwardingOnly: true,
  })

  expect(describeHosts(access)).toEqual([
    { file: page, domains: ['optimization', 'resume'] },
  ])

  expect(
    describeEntry(foreignPort, 'export const score = 1', access).hostFeatures,
  ).toEqual(['src/pages/resume', 'src/store/resume'])
})

test('同一页面的纯契约可按导出名复用，其他页面、写入、混合导入和动态依赖仍独立授权', () => {
  const read: Access = {
    from: page,
    to: 'src/modules/resume/contracts/identity.ts',
    kind: 'static',
    symbols: ['isOfflineResumeId'],
    line: 1,
  }

  const moved = { ...read, from: 'src/pages/resume/components/card.tsx' }
  const allowed = [accessKey(read)]

  expect(compareAccess(allowed, [moved])).toEqual({ added: [], unused: [] })
  expect(compareAccess(allowed, [])).toEqual({ added: [], unused: allowed })

  for (const item of [
    { ...moved, from: store },
    { ...moved, from: 'src/pages/home/index.tsx' },
    { ...moved, symbols: ['isCloudResumeId'] },
  ]) {
    expect(compareAccess(allowed, [item]).added).toHaveLength(1)
  }

  for (const patch of [
    { kind: 'dynamic' as const },
    { to: port },
    { to: adapter },
    { symbols: ['save'] },
    { symbols: ['isOfflineResumeId', 'type Resume'] },
    { symbols: ['export isOfflineResumeId'] },
    { symbols: ['*'] },
  ]) {
    expect(accessKey({ ...read, ...patch })).not.toBe(
      accessKey({ ...moved, ...patch }),
    )
  }
})

test('同一装配功能改名可复用纯类型与明确审过的查询，写入和跨域依然逐处授权', () => {
  const from = 'src/composition/resume/document/open.ts'
  const sibling = 'src/composition/resume/document/another.ts'

  const type = {
    from,
    to: 'src/modules/resume/adapters/automerge/document/schema.ts',
    kind: 'type',
    symbols: ['type AutomergeResumeDocument'],
    line: 1,
  } as const

  const read: Access = {
    ...type,
    kind: 'static',
    symbols: ['readAutomergeSnapshot'],
    to: 'src/modules/resume/adapters/automerge/document/read-snapshot.ts',
  }

  for (const item of [read, { ...type, symbols: [...type.symbols] }]) {
    expect(accessKey(item)).toBe(accessKey({ ...item, from: sibling }))

    for (const other of [
      sibling.replace('/document/', '/offline/'),
      sibling.replace('/resume/', '/history/'),
    ])
      expect(accessKey(item)).not.toBe(accessKey({ ...item, from: other }))
  }

  for (const edge of [
    { ...read, symbols: ['writeAutomergeSnapshot'] },
    {
      ...read,
      to: 'src/composition/resume/offline/local-documents.ts',
      symbols: ['getOfflineResumeById'],
    },
    { ...read, kind: 'dynamic' as const },
    { ...read, symbols: ['export readAutomergeSnapshot'] },
    { ...read, to: 'src/modules/tracker/contracts/reads.ts' },
  ])
    expect(accessKey(edge)).not.toBe(accessKey({ ...edge, from: sibling }))
})
