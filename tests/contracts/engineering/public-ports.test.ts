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
  invalidExport,
  exposesStorageDetails,
  type Access,
} from '../../../scripts/architecture/public-access'

import { hostViolations } from '../../../scripts/architecture/host-access'

const caller = 'src/modules/optimization/adapters/reports.ts'
const adapter = 'src/modules/resume/adapters/cloud/rows.ts'
const adapterIndex = 'src/modules/resume/adapters/cloud/index.ts'
const business = 'src/modules/resume/domain/revision.ts'
const query = 'src/modules/resume/application/read.ts'
const contract = 'src/modules/resume/contracts/revision.ts'
const api = 'src/modules/resume/public/reads.ts'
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
      api,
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
  ['server/worker.ts', "import { read } from '@/modules/resume/public/reads'"],
  [caller, "import {read} from '@/modules/resume/public/reads'"],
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
])('禁止私有依赖 %s → %s', (from, source) => {
  const [edge] = scan(from, source)

  expect(violatesBoundary(edge)).toBe(true)
})

test('允许通过公开契约、所属装配和指定的具名查询协作', () => {
  const edges = [
    ...scan(
      caller,
      "import type {Revision} from '@/modules/resume/contracts/revision'",
    ),
    ...scan(page, "import {read} from '@/modules/resume/public/reads'"),
    ...scan(foreignPort, "import {read} from '@/modules/resume/public/reads'"),
    ...scan(port, "export {read} from '@/modules/resume/adapters/cloud/rows'"),
    ...scan(
      page,
      "const {read: query}=await import('@/composition/resume/revision')",
    ),
    ...scan(foreignPort, "import {read} from '@/composition/resume/revision'"),
  ]

  expect(edges.filter(violatesBoundary)).toEqual([])
})

test('对外只允许按用途读取，改别名或只暴露类型也不能开放表与游标', () => {
  for (const source of [
    "export {readOwnedResumeRow as read} from '@/modules/resume/adapters/cloud/rows'",
    "import type {ResumeDB as Schema} from '@/modules/resume/adapters/cloud/rows'",
    "const {openResumeRead: open} = await import('@/modules/resume/adapters/cloud/rows')",
  ])
    expect(scan(port, source).filter(exposesStorageDetails)).toHaveLength(1)
})

test('动态导入不能把 Promise 的 catch 和 finally 当成具体导出', () => {
  for (const method of ['catch', 'finally']) {
    const [access] = scan(
      page,
      `const module=import('@/composition/resume/revision').${method}(()=>{})`,
    )

    expect(access.symbols).toEqual(['*'])
  }
})

test('跨域装配不能反向依赖使用本域契约的上游', () => {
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

test('宿主桥接的访问仍需核对调用方所属领域', () => {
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

test('宿主不能使用运行时路径越过静态检查', () => {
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

  expect(all.filter(invalidExport)).toHaveLength(1)
  expect(named.filter(invalidExport)).toEqual([])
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

test('状态、契约、跨域环和内核检查覆盖类型及动态依赖', () => {
  const to = 'src/modules/b/adapters/queries.ts'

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

  expect(passes.filter(invalidExport)).toHaveLength(1)
  expect(types.filter(invalidExport)).toHaveLength(1)
  expect(imports.filter(invalidExport)).toEqual([])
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

test('宿主通过中转调用读写能力时也必须经过公开入口', () => {
  const via = 'src/bridge.ts'
  const client = 'src/lib/transport/supabase/client.ts'

  for (const kind of ['static', 'type', 'dynamic'] as const) {
    for (const [from, to] of [
      [page, adapter],
      [store, client],
      [store, 'src/store/other/slice.ts'],
      [foreignPort, query],
      ['src/flows/share/read.ts', 'src/lib/transport/supabase/session.ts'],
    ]) {
      expect(
        privatePaths([
          { from, to: via, kind },
          { from: via, to, kind },
        ]),
      ).toEqual([[from, via, to].join(' → ')])
    }

    for (const to of [port, api])
      expect(
        privatePaths([
          { from: page, to, kind },
          { from: to, to: adapter, kind },
        ]),
      ).toEqual([])
  }
})

test('公开端口不能把客户端、关联字段或底层读取改名后转出', () => {
  for (const from of [api, port]) {
    const ref = '@/modules/resume/adapters/cloud/rows'

    for (const statement of [
      "export {getDB as load} from '" + ref + "'",
      "const {['getDB']: load}=await import('" + ref + "')",
    ])
      expect(scan(from, statement).filter(exposesStorageDetails)).toHaveLength(
        1,
      )

    for (const to of ['client', 'resume-relations', 'ats-reports'])
      expect(
        invalidExport({
          from,
          to: 'src/lib/transport/supabase/' + to + '.ts',
          kind: 'static',
          symbols: ['export default'],
          line: 1,
        }),
      ).toBe(true)
  }

  expect(
    scan(
      adapterIndex,
      "export {ResumeDB as Alias} from '@/modules/resume/adapters/cloud/rows'",
    ).filter(exposesStorageDetails),
  ).toHaveLength(1)
})

test('先改为本地名称再转出仍然检查原始符号', () => {
  const hidden = scan(
    adapterIndex,
    "import type {ResumeDB as Data} from './rows'; export type {Data as Page}",
  )

  expect(hidden.filter(exposesStorageDetails)).toHaveLength(1)

  for (const end of ['export {load as fetch}', 'export default load']) {
    const forwarded = scan(
      foreignPort,
      "import {read as load} from '@/composition/resume/revision'; " + end,
    )

    expect(forwarded.filter(invalidExport)).toHaveLength(1)
  }
})
