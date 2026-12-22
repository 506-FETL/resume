import type { Dependency } from './import-graph'
import { cycles, staticImports } from './import-graph'

const kernel = /^src\/modules\/[^/]+\/(contracts|domain|application)\//
const rules = /^src\/modules\/[^/]+\/(contracts|domain)\//
const outer = /^src\/(app|pages|flows|features|routes|store)\//
const technical = /^src\/(lib|components|hooks|utils)\//

const ui =
  /^src\/(hooks|components|lib\/transport|modules\/[^/]+\/(adapters|ui))\//

const purePackages = new Set([
  'zod',
  'lodash/cloneDeepWith',
  'lodash/escapeRegExp',
  'lodash/throttle',
])

export function violatesBoundary({ from, to }: Dependency) {
  if (
    /^src\/(pages|store)\//.test(from) &&
    to === 'src/lib/transport/supabase/client.ts'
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
  if (
    from.startsWith('src/modules/share/') &&
    to.startsWith('src/modules/review/adapters/')
  )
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
    ...packages.filter((edge) => edge.kind !== 'type'),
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

export function kernelCycles(edges: Dependency[]) {
  const contexts: Dependency[] = []

  for (const { from, to, kind } of edges) {
    if (!kernel.test(from) || !kernel.test(to) || kind === 'type') continue

    const source = from.split('/')[2],
      target = to.split('/')[2]

    if (source !== target)
      contexts.push({ from: source, to: target, kind: 'static' })
  }

  return cycles(staticImports(contexts))
}
