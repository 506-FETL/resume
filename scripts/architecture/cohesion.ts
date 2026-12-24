import ts from 'typescript'
import type { Access } from './public-access.ts'

function ownership(file: string) {
  return /^src\/(?:modules|composition)\/([^/]+)\//.exec(file)?.[1]
}

function unique(values: string[]) {
  return [...new Set(values)].sort()
}

function outwardNames(statement: ts.Statement) {
  if (!ts.isExportDeclaration(statement) || !statement.moduleSpecifier)
    return []

  const items = statement.exportClause

  return items && ts.isNamedExports(items)
    ? items.elements.map((item) => item.name.text)
    : []
}

function forwardingOnly(source: ts.SourceFile) {
  return (
    source.statements.length > 0 &&
    source.statements.every(
      (statement) =>
        ts.isExportDeclaration(statement) && Boolean(statement.moduleSpecifier),
    )
  )
}

function hostFeature(file: string) {
  return /^src\/(?:pages|store|flows)\/[^/]+/.exec(file)?.[0]
}

export function describeHosts(access: Access[]) {
  const hosts = new Map<string, string[]>()

  for (const { from, to, kind } of access) {
    const owner = ownership(to)

    if (kind === 'type' || !hostFeature(from) || !owner) continue

    const domains = hosts.get(from) ?? []

    domains.push(owner)
    hosts.set(from, domains)
  }

  return [...hosts]
    .map(([file, domains]) => ({ file, domains: unique(domains) }))
    .filter(({ domains }) => domains.length > 1)
    .sort(
      (a, b) =>
        b.domains.length - a.domains.length || a.file.localeCompare(b.file),
    )
}

// 统计引用到公开面的实际名字。别名看导出侧，加载方式看消费侧。
export function describeEntry(file: string, code: string, access: Access[]) {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest)

  return describeSource(file, source, access)
}

function describeSource(file: string, source: ts.SourceFile, access: Access[]) {
  const incoming = access.filter(({ to }) => to === file)
  const outgoing = access.filter(({ from }) => from === file)
  const forwarded = unique(source.statements.flatMap(outwardNames))

  const used = unique(
    incoming.flatMap(({ symbols }) =>
      symbols.map((symbol) => symbol.replace(/^(?:export )?(?:type )?/, '')),
    ),
  )

  const consumers = unique(incoming.map(({ from }) => from))

  return {
    file,
    forwardingOnly: forwardingOnly(source),
    hostFeatures: unique(
      consumers
        .map(hostFeature)
        .filter((name): name is string => Boolean(name)),
    ),
    consumers: consumers.length,
    externalDomains: unique(
      consumers
        .map(ownership)
        .filter((name): name is string =>
          Boolean(name && name !== ownership(file)),
        ),
    ),
    loading: unique(incoming.map(({ kind }) => kind)),
    used,
    unusedForwards: used.includes('*')
      ? []
      : forwarded.filter((name) => !used.includes(name)),
    runtimeSources: unique(
      outgoing.filter(({ kind }) => kind !== 'type').map(({ to }) => to),
    ),
  }
}

export function describeBoundaries(
  files: Iterable<string>,
  access: Access[],
  read: (file: string) => string,
) {
  return [...files]
    .flatMap((file) => {
      const source = ts.createSourceFile(
        file,
        read(file),
        ts.ScriptTarget.Latest,
      )

      if (
        !/^src\/(?:composition|modules\/[^/]+\/(?:contracts|public))\//.test(
          file,
        ) &&
        !forwardingOnly(source)
      )
        return []

      return [describeSource(file, source, access)]
    })
    .sort(
      (a, b) =>
        b.externalDomains.length - a.externalDomains.length ||
        b.consumers - a.consumers ||
        a.file.localeCompare(b.file),
    )
}
