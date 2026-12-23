import { readFileSync, readdirSync } from 'node:fs'
import { posix } from 'node:path'
import ts from 'typescript'
import { accessSymbols, type Access } from './public-access.ts'

export type Dependency = {
  from: string
  to: string
  kind: 'static' | 'dynamic' | 'type'
}

export function sources(directory: string) {
  return readdirSync(directory, { recursive: true, encoding: 'utf8' })
    .map((name) => directory + '/' + name.replaceAll('\\', '/'))
    .filter(
      (file) =>
        /\.(?:tsx?|mjs|js)$/.test(file) &&
        !file.endsWith('.d.ts') &&
        !file.includes('/__SPEC__/'),
    )
}

function resolve(from: string, specifier: string, files: Set<string>) {
  const [source] = specifier.split(/[?#]/)
  let base: string

  if (source.startsWith('@/')) base = posix.join('src', source.slice(2))
  else if (source.startsWith('/src/')) base = posix.normalize(source.slice(1))
  else if (source.startsWith('.'))
    base = posix.join(posix.dirname(from), source)
  else return

  // Node ESM 入口会按编译后的 .js 扩展名引用 TypeScript。
  for (const stem of [base, base + '/index']) {
    for (const suffix of ['', '.ts', '.tsx', '.mjs', '.js']) {
      if (files.has(stem + suffix)) return stem + suffix
    }
  }

  const tsFile = base.replace(/\.js$/, '.ts')

  return files.has(tsFile) ? tsFile : undefined
}

export function imports(
  from: string,
  code: string,
  files: Set<string>,
  packages?: Dependency[],
  unresolved?: Dependency[],
  access?: Access[],
) {
  const source = ts.createSourceFile(from, code, ts.ScriptTarget.Latest, true)
  const result: Dependency[] = []

  function add(name: ts.Node | undefined, kind: Dependency['kind']) {
    if (!name || !ts.isStringLiteralLike(name)) {
      unresolved?.push({
        from,
        kind,
        to: '<computed>:' + (name?.getText(source) ?? ''),
      })

      return
    }

    const to = resolve(from, name.text, files)

    if (to) {
      result.push({ from, to, kind })

      access?.push({
        from,
        to,
        kind,
        symbols: accessSymbols(name, kind),
        line: source.getLineAndCharacterOfPosition(name.getStart()).line + 1,
      })
    } else if (!/^(?:[./]|@[/])/.test(name.text))
      packages?.push({ from, to: name.text, kind })
    else unresolved?.push({ from, to: name.text, kind })
  }

  function visit(node: ts.Node) {
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause
      const named = clause?.namedBindings

      const typeOnly =
        clause?.isTypeOnly ||
        (!clause?.name &&
          named &&
          ts.isNamedImports(named) &&
          named.elements.length > 0 &&
          named.elements.every((item) => item.isTypeOnly))

      add(node.moduleSpecifier, typeOnly ? 'type' : 'static')
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      const names = node.exportClause

      const typeOnly =
        node.isTypeOnly ||
        (names &&
          ts.isNamedExports(names) &&
          names.elements.length > 0 &&
          names.elements.every((item) => item.isTypeOnly))

      add(node.moduleSpecifier, typeOnly ? 'type' : 'static')
    } else if (ts.isCallExpression(node)) {
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword)
        add(node.arguments[0], 'dynamic')
      else if (
        ts.isIdentifier(node.expression) &&
        node.expression.text === 'require'
      )
        add(node.arguments[0], 'static')
    } else if (
      ts.isImportTypeNode(node) &&
      ts.isLiteralTypeNode(node.argument)
    ) {
      add(node.argument.literal, 'type')
    } else if (ts.isExternalModuleReference(node))
      add(node.expression, 'static')

    ts.forEachChild(node, visit)
  }

  visit(source)

  return result
}

export function readGraph() {
  const files = new Set(
    ['src', 'server', 'api', 'supabase/functions'].flatMap(sources),
  )

  const access: Access[] = []
  const packages: Dependency[] = []
  const unresolved: Dependency[] = []

  const edges = [...files].flatMap((file) =>
    imports(
      file,
      readFileSync(file, 'utf8'),
      files,
      packages,
      unresolved,
      access,
    ),
  )

  return { files, edges, packages, unresolved, access }
}

export function staticImports(edges: Dependency[]) {
  const graph = new Map<string, Set<string>>()

  for (const { from, to, kind } of edges) {
    if (kind !== 'static') continue

    if (!graph.has(from)) graph.set(from, new Set())

    graph.get(from)!.add(to)
  }

  return graph
}

export function reachable(graph: Map<string, Set<string>>, from: string) {
  const seen = new Set([from])

  for (const name of seen) {
    for (const to of graph.get(name) ?? []) seen.add(to)
  }

  return seen
}

// 同一环上的文件作为一个整体报告，避免为每条可达路径生成重复错误。
export function cycles(graph: Map<string, Set<string>>) {
  const order = new Map<string, number>()
  const low = new Map<string, number>()
  const stack: string[] = []
  const active = new Set<string>()
  const groups: string[][] = []

  function visit(file: string) {
    const position = order.size

    order.set(file, position)
    low.set(file, position)
    stack.push(file)
    active.add(file)

    for (const next of graph.get(file) ?? []) {
      if (!order.has(next)) {
        visit(next)
        low.set(file, Math.min(low.get(file)!, low.get(next)!))
      } else if (active.has(next))
        low.set(file, Math.min(low.get(file)!, order.get(next)!))
    }

    if (low.get(file) !== position) return

    const group: string[] = []

    while (stack.length) {
      const member = stack.pop()!

      active.delete(member)
      group.push(member)

      if (member === file) break
    }

    if (group.length > 1 || graph.get(file)?.has(file))
      groups.push(group.sort())
  }

  for (const file of graph.keys()) if (!order.has(file)) visit(file)

  return groups.sort((a, b) => a[0].localeCompare(b[0]))
}
