import ts from 'typescript'
import type { Dependency } from './import-graph'

export type Access = Dependency & { symbols: string[]; line: number }

function bindingName(item: ts.BindingElement) {
  const key = item.propertyName ?? item.name

  if (item.dotDotDotToken) return '*'
  if (ts.isIdentifier(key) || ts.isStringLiteralLike(key)) return key.text
  if (ts.isComputedPropertyName(key) && ts.isStringLiteralLike(key.expression))
    return key.expression.text

  return '*'
}

// export { local as api } 和直接转导出要追溯到同一条原始导入。
export function forwardedBindings(source: ts.SourceFile) {
  const names = new Set<string>()

  for (const statement of source.statements) {
    if (
      ts.isExportAssignment(statement) &&
      ts.isIdentifier(statement.expression)
    )
      names.add(statement.expression.text)
    if (!ts.isExportDeclaration(statement) || statement.moduleSpecifier)
      continue

    const clause = statement.exportClause

    if (clause && ts.isNamedExports(clause))
      for (const item of clause.elements)
        names.add((item.propertyName ?? item.name).text)
  }

  return names
}

export function accessSymbols(
  name: ts.StringLiteralLike,
  kind: Dependency['kind'],
  forwarded?: Set<string>,
) {
  const node = name.parent

  const format = (s: string, type?: boolean) =>
    type || kind === 'type' ? 'type ' + s : s

  if (ts.isImportDeclaration(node)) {
    const clause = node.importClause

    if (!clause) return ['side-effect']

    const bindings = clause.namedBindings
    const symbols: string[] = []

    const add = (local: string, original: string, type?: boolean) =>
      symbols.push(
        (forwarded?.has(local) ? 'export ' : '') + format(original, type),
      )

    if (clause.name) add(clause.name.text, 'default')

    if (bindings && ts.isNamedImports(bindings)) {
      for (const item of bindings.elements)
        add(
          item.name.text,
          (item.propertyName ?? item.name).text,
          item.isTypeOnly,
        )
    } else if (bindings) add(bindings.name.text, '*')

    return symbols.sort()
  }
  if (ts.isExportDeclaration(node)) {
    const bindings = node.exportClause

    if (!bindings || !ts.isNamedExports(bindings))
      return ['export ' + format('*')]

    return bindings.elements
      .map(
        (item) =>
          'export ' +
          format((item.propertyName ?? item.name).text, item.isTypeOnly),
      )
      .sort()
  }
  if (ts.isLiteralTypeNode(node) && ts.isImportTypeNode(node.parent))
    return [format(node.parent.qualifier?.getText() ?? '*')]
  // 动态加载的解构和属性访问也按原导出名追踪，避免本地别名掩盖调用来源。
  if (ts.isCallExpression(node)) {
    let current: ts.Node = node

    while (
      ts.isAwaitExpression(current.parent) ||
      ts.isParenthesizedExpression(current.parent)
    )
      current = current.parent

    const access = current.parent

    if (
      ts.isArrayLiteralExpression(access) &&
      ts.isCallExpression(access.parent) &&
      access.parent.expression.getText() === 'Promise.all'
    ) {
      let result: ts.Node = access.parent

      while (ts.isAwaitExpression(result.parent)) result = result.parent

      const declaration = result.parent

      if (
        ts.isVariableDeclaration(declaration) &&
        ts.isArrayBindingPattern(declaration.name)
      ) {
        const entry = declaration.name.elements[access.elements.indexOf(node)]

        if (
          entry &&
          ts.isBindingElement(entry) &&
          ts.isObjectBindingPattern(entry.name)
        )
          return entry.name.elements.map(bindingName).sort()
      }
    }
    if (
      ts.isVariableDeclaration(access) &&
      ts.isObjectBindingPattern(access.name)
    )
      return access.name.elements.map(bindingName).sort()
    if (ts.isPropertyAccessExpression(access)) {
      if (access.name.text !== 'then') {
        if (['catch', 'finally'].includes(access.name.text)) return ['*']

        return [access.name.text]
      }

      const call = access.parent

      if (ts.isCallExpression(call)) {
        const then = call.arguments[0]

        if (then && ts.isArrowFunction(then)) {
          const binding = then.parameters[0]?.name

          if (binding && ts.isObjectBindingPattern(binding))
            return binding.elements.map(bindingName).sort()
          if (
            binding &&
            ts.isPropertyAccessExpression(then.body) &&
            then.body.expression.getText() === binding.getText()
          )
            return [then.body.name.text]
        }
      }
    }
  }

  return [format('*')]
}

// 任意 SQL 字段、索引与事务对象只供简历持久化内部使用。
const storageDetails = new Set([
  'getDB',
  'openResumeRead',
  'readOrderedResumeIds',
  'ResumeDB',
  'getResumeById',
  'getOfflineResumeProjection',
  'readOwnedResumeRow',
  'resolveVariantTarget',
])

export function exposesStorageDetails({ from, to, symbols }: Access) {
  if (!/^(?:src\/modules|src\/composition)\/resume\//.test(to)) return false

  const internal = from.startsWith('src/modules/resume/') && !isPort(from)

  return symbols.some(
    (name) =>
      (!internal || name.startsWith('export ')) &&
      storageDetails.has(name.replace(/^(?:export )?(?:type )?/, '')),
  )
}

export function isPort(file: string) {
  return /^src\/(?:composition\/[^/]+|modules\/[^/]+\/public)\//.test(file)
}

export function crossesBoundary({ from, to }: Dependency) {
  if (isPort(to)) return true

  return (
    to.startsWith('src/modules/') &&
    (!from.startsWith('src/modules/') ||
      to.split('/')[2] !== from.split('/')[2])
  )
}

const relations =
  /^src\/lib\/transport\/supabase\/(?:resume-relations|ats-reports)\.ts$/

export function invalidExport({ from, to, symbols }: Access) {
  const contract = /^src\/modules\/[^/]+\/contracts\//
  const forwarded = symbols.some((name) => name.startsWith('export '))

  // 关联字段只供适配器组装固定查询，不允许宿主自行拼接。
  if (relations.test(to))
    return (
      !/^src\/modules\/[^/]+\/adapters\//.test(from) ||
      forwarded ||
      symbols.includes('*')
    )

  if (!forwarded || (!isPort(from) && !contract.test(from))) return false

  return (
    symbols.some((name) => name.endsWith('*')) ||
    to === 'src/lib/transport/supabase/client.ts' ||
    (isPort(from) && (isPort(to) || contract.test(to)))
  )
}
