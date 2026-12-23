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

// 统计引用到公开面的实际名字。别名看导出侧，加载方式看消费侧。
export function describeEntry(file: string, code: string, access: Access[]) {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest)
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
    forwardingOnly:
      source.statements.length > 0 &&
      source.statements.every(
        (statement) =>
          ts.isExportDeclaration(statement) &&
          Boolean(statement.moduleSpecifier),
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
    .filter((file) =>
      /^src\/(?:composition|modules\/[^/]+\/contracts)\//.test(file),
    )
    .map((file) => describeEntry(file, read(file), access))
    .sort(
      (a, b) =>
        b.externalDomains.length - a.externalDomains.length ||
        b.consumers - a.consumers ||
        a.file.localeCompare(b.file),
    )
}
