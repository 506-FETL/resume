import type { Dependency } from './import-graph.ts'
import { cycles, staticImports } from './import-graph.ts'

const kernel = /^src\/modules\/[^/]+\/(contracts|domain|application)\//
const rules = /^src\/modules\/[^/]+\/(contracts|domain)\//
const outer = /^src\/(app|pages|flows|features|routes|store|composition)\//
const technical = /^src\/(lib|components|hooks|utils)\//

const ui =
  /^src\/(hooks|components|lib\/transport|modules\/[^/]+\/(adapters|ui))\//

const purePackages = new Set([
  'zod',
  'lodash/cloneDeepWith',
  'lodash/escapeRegExp',
  'lodash/get',
  'lodash/isEqual',
  'lodash/throttle',
  'lodash/toPath',
])

const modulePath = /^src\/modules\/([^/]+)\/([^/]+)/
const composition = /^src\/composition\/([^/]+)\//

export function violatesBoundary({ from, to }: Dependency) {
  const consumer = modulePath.exec(from)
  const provider = modulePath.exec(to)
  const binding = composition.exec(from)

  // 即使登记了符号也不能跨域使用实现，组合入口不能成为业务模块的后门。
  if (provider && consumer?.[1] !== provider[1]) {
    if (consumer && provider[2] !== 'contracts') return true
    if (provider[2] === 'adapters' && binding?.[1] !== provider[1]) return true
    if (binding && binding[1] !== provider[1] && provider[2] !== 'contracts')
      return true
  }

  if (binding && outer.test(to) && !composition.test(to)) return true
  if (consumer && /^src\/(?:home|guides)\//.test(to)) return true

  if (
    /^src\/(pages|store|flows|routes)\//.test(from) &&
    to === 'src/lib/transport/supabase/client.ts'
  )
    return true
  if (from.startsWith('src/store/') && to.startsWith('src/store/')) {
    const storeName = (path: string) =>
      path.split('/')[2].replace(/\.tsx?$/, '')

    return storeName(from) !== storeName(to)
  }
  if (
    /^src\/modules\/[^/]+\/contracts\//.test(from) &&
    /^src\/modules\/[^/]+\/(?!contracts\/)/.test(to)
  )
    return true
  if (technical.test(from))
    return outer.test(to) || to.startsWith('src/modules/')
  if (from.startsWith('src/store/'))
    return /^src\/(flows|features|pages|routes|app)\//.test(to)
  if (from.startsWith('src/flows/assistant/tools/commands/'))
    return to.startsWith('src/store/')
  if (!from.startsWith('src/modules/')) return false
  if (outer.test(to)) return true
  if (kernel.test(from) && ui.test(to)) return true
  if (rules.test(from) && /^src\/modules\/[^/]+\/application\//.test(to))
    return true

  return false
}

// 同时追踪类型、动态导入和转导出。按广度优先保留每个目标的最短调用链。
export function kernelLeaks(
  files: Set<string>,
  edges: Dependency[],
  packages: Dependency[],
  assets: Dependency[],
) {
  const next = new Map<string, Dependency[]>()

  for (const edge of [
    ...edges,
    ...assets.filter(
      ({ from, to }) =>
        !(
          from === 'src/modules/assistant/knowledge/catalog.ts' &&
          to.endsWith('.md?raw')
        ),
    ),
    ...packages.filter((edge) => edge.kind !== 'type' || edge.to !== 'csstype'),
  ]) {
    if (!next.has(edge.from)) next.set(edge.from, [])

    next.get(edge.from)!.push(edge)
  }

  const violations: string[] = []

  for (const start of files) {
    if (
      !kernel.test(start) &&
      start !== 'src/modules/assistant/skills/catalog.ts'
    )
      continue

    const paths = new Map([[start, [start]]])

    for (const [file, path] of paths) {
      for (const { to } of next.get(file) ?? []) {
        if (paths.has(to)) continue

        const chain = [...path, to]

        if (
          outer.test(to) ||
          ui.test(to) ||
          (!files.has(to) && !purePackages.has(to)) ||
          (rules.test(start) && /^src\/modules\/[^/]+\/application\//.test(to))
        ) {
          violations.push(chain.join(' → '))
        } else paths.set(to, chain)
      }
    }
  }

  return violations
}

export function moduleCycles(
  edges: Dependency[],
  scope: 'kernel' | 'runtime' | 'all' = 'kernel',
) {
  const include = scope !== 'kernel' ? /^src\/(modules|composition)\// : kernel
  const contexts: Dependency[] = []

  for (const { from, to, kind } of edges) {
    if (
      !include.test(from) ||
      !include.test(to) ||
      (scope !== 'all' && kind === 'type')
    )
      continue

    const source = from.split('/')[2],
      target = to.split('/')[2]

    if (source !== target)
      contexts.push({ from: source, to: target, kind: 'static' })
  }

  return cycles(staticImports(contexts))
}

// 所有业务文件都作为起点，防止第三方中继把私有实现伪装为宿主公开入口。
export function privatePaths(edges: Dependency[]) {
  const outgoing = new Map<string, string[]>()
  const roots = new Map<string, Set<string>>()

  for (const { from, to } of edges) {
    const owner = modulePath.exec(from)?.[1]

    if (owner) {
      if (!roots.has(owner)) roots.set(owner, new Set())

      roots.get(owner)!.add(from)
    }

    if (!outgoing.has(from)) outgoing.set(from, [])

    outgoing.get(from)!.push(to)
  }

  const violations: string[] = []

  for (const [owner, sources] of roots) {
    const paths = new Map([...sources].map((file) => [file, [file]]))

    for (const [file, path] of paths) {
      for (const to of outgoing.get(file) ?? []) {
        if (paths.has(to)) continue

        const target = modulePath.exec(to)
        const trail = [...path, to]

        if (
          composition.test(to) ||
          (target && target[1] !== owner && target[2] !== 'contracts')
        ) {
          violations.push(trail.join(' → '))
          continue
        }

        paths.set(to, trail)
      }
    }
  }

  return violations
}
