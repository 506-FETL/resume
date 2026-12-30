import { isPort } from './public-access.ts'
import type { Dependency } from './import-graph.ts'
import { cycles, staticImports } from './import-graph.ts'

const kernel = /^src\/modules\/[^/]+\/(contracts|domain|application)\//
const rules = /^src\/modules\/[^/]+\/(contracts|domain)\//
const outer = /^src\/(app|pages|flows|features|routes|store|composition)\//
const technical = /^src\/(lib|components|hooks|utils)\//

const ui =
  /^src\/(hooks|components|lib\/transport|modules\/[^/]+\/(adapters|public|ui))\//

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
const host = /^src\/(?:pages|store|flows|routes)\//
const composition = /^src\/composition\/([^/]+)\//

export function violatesBoundary({ from, to }: Dependency) {
  const consumer = modulePath.exec(from)
  const provider = modulePath.exec(to)
  const binding = composition.exec(from)

  // 领域之间只依赖契约。跨域装配可以消费另一方的具名公开入口。
  if (provider && consumer?.[1] !== provider[1]) {
    if (consumer && provider[2] !== 'contracts') return true
    if (provider[2] === 'adapters' && binding?.[1] !== provider[1]) return true
    if (
      binding &&
      binding[1] !== provider[1] &&
      provider[2] !== 'contracts' &&
      !isPort(to)
    )
      return true
  }

  if (
    !from.startsWith('src/') &&
    (isPort(to) || (provider && provider[2] !== 'contracts'))
  )
    return true
  if (binding && outer.test(to) && !composition.test(to)) return true
  if (consumer && /^src\/(?:home|guides)\//.test(to)) return true

  if (host.test(from) && to === 'src/lib/transport/supabase/client.ts')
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

function boundaryGroup(file: string) {
  if (/^src\/(?:modules|composition|store)\//.test(file))
    return file.split('/').slice(0, 3).join('/')

  if (host.test(file)) return 'host'
}

// 用原调用方的身份检查中继文件。宿主遇到公开入口就停止，入口内部单独检查。
export function privatePaths(edges: Dependency[]) {
  const outgoing = new Map<string, string[]>()
  const roots = new Map<string, Set<string>>()

  for (const { from, to } of edges) {
    const group = boundaryGroup(from)

    if (group) {
      if (!roots.has(group)) roots.set(group, new Set())

      roots.get(group)!.add(from)
    }

    if (!outgoing.has(from)) outgoing.set(from, [])

    outgoing.get(from)!.push(to)
  }

  const violations: string[] = []

  for (const sources of roots.values()) {
    const paths = new Map([...sources].map((file) => [file, [file]]))

    for (const [file, path] of paths) {
      const from = path[0]

      for (const to of outgoing.get(file) ?? []) {
        if (paths.has(to)) continue

        const trail = [...path, to]

        if ((host.test(from) || composition.test(from)) && isPort(to)) continue

        if (
          (host.test(from) && to.startsWith('src/lib/transport/')) ||
          violatesBoundary({ from, to, kind: 'static' })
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
