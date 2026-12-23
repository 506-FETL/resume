import ts from 'typescript'
import type { Dependency } from './import-graph'

export type Access = Dependency & { symbols: string[]; line: number }

export function accessSymbols(
  name: ts.StringLiteralLike,
  kind: Dependency['kind'],
) {
  const node = name.parent

  const format = (s: string, type?: boolean) =>
    type || kind === 'type' ? 'type ' + s : s

  if (ts.isImportDeclaration(node)) {
    const clause = node.importClause

    if (!clause) return ['side-effect']

    const bindings = clause.namedBindings
    const symbols: string[] = clause.name ? [format('default')] : []

    if (bindings && ts.isNamedImports(bindings)) {
      for (const item of bindings.elements)
        symbols.push(
          format((item.propertyName ?? item.name).text, item.isTypeOnly),
        )
    } else if (bindings) symbols.push(format('*'))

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
  // 动态加载的解构和属性访问也按原导出名登记，避免本地别名放宽权限。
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
          return entry.name.elements
            .map((item) =>
              item.dotDotDotToken
                ? '*'
                : (item.propertyName ?? item.name).getText(),
            )
            .sort()
      }
    }
    if (
      ts.isVariableDeclaration(access) &&
      ts.isObjectBindingPattern(access.name)
    )
      return access.name.elements
        .map((item) =>
          item.dotDotDotToken
            ? '*'
            : (item.propertyName ?? item.name).getText(),
        )
        .sort()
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
            return binding.elements
              .map((item) =>
                item.dotDotDotToken
                  ? '*'
                  : (item.propertyName ?? item.name).getText(),
              )
              .sort()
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

// 宿主和外域需要授权，同域私有引用由分层检查。
export function controlled({ from, to }: Dependency) {
  if (to.startsWith('src/composition/')) return true
  if (!to.startsWith('src/modules/')) return false

  return (
    !from.startsWith('src/modules/') || to.split('/')[2] !== from.split('/')[2]
  )
}

// 只复用编译后被擦除的公开类型。层、宿主功能和契约文件均参与授权。
export function typeConsumerScope({ from, to, kind, symbols }: Access) {
  if (
    kind !== 'type' ||
    !/^src\/modules\/[^/]+\/contracts\//.test(to) ||
    !symbols.length ||
    !symbols.every((name) => /^type [\w$]+$/.test(name))
  )
    return

  return /^src\/(?:(?:pages|store|flows)\/[^/]+|modules\/[^/]+\/(?:contracts|application|domain|ui))\//.exec(
    from,
  )?.[0]
}

export function accessKey(item: Access) {
  const { from, to, kind, symbols } = item

  const runtime = from.startsWith('supabase/')
    ? 'edge'
    : from.startsWith('src/')
      ? 'browser'
      : 'node'

  return [
    to,
    kind,
    runtime,
    typeConsumerScope(item) ?? from,
    symbols.join(','),
  ].join('\t')
}

// 任意 SQL 字段、索引与事务对象只供简历持久化内部使用。
// 即使有人将入口加入许可表，也不能对外提供这些能力。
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

export function exposesStorageDetails(edge: Access) {
  return (
    /^(?:src\/modules|src\/composition)\/resume\//.test(edge.to) &&
    !edge.from.startsWith('src/modules/resume/') &&
    edge.symbols.some((name) =>
      storageDetails.has(name.replace(/^(?:export )?(?:type )?/, '')),
    )
  )
}

export function compareAccess(allowed: Iterable<string>, access: Access[]) {
  const seen = new Set<string>()
  const missing = new Set(allowed)
  const added: string[] = []

  for (const item of access.filter(controlled)) {
    const key = accessKey(item)

    if (seen.has(key)) continue

    seen.add(key)

    if (!missing.delete(key)) added.push(key)
  }

  return { added, unused: [...missing] }
}

export function unapprovedExports({ from, to, symbols }: Access) {
  const binding = from.startsWith('src/composition/')
  const contract = /^src\/modules\/[^/]+\/contracts\//

  if (!binding && !contract.test(from)) return false

  return symbols.some((name) => {
    if (!name.startsWith('export ')) return false
    if (name.endsWith('*')) return true

    // 调用方可以直接使用原契约或已有装配。装配之间只允许消费能力。
    return binding && (to.startsWith('src/composition/') || contract.test(to))
  })
}

// 协议中声明的是服务端已有的单次联表读取，不提供任意拼接字段的入口。
const relations = 'src/lib/transport/supabase/resume-relations.ts'
const reports = 'src/lib/transport/supabase/ats-reports.ts'

export const resumeRelations = [
  ['src/modules/optimization/adapters/ats.ts', reports, 'atsReportFields'],
  [
    'src/modules/resume/adapters/supabase/ats-projections.ts',
    reports,
    'atsReportWithResume,atsScoreReference,resumeWithAtsReport',
  ],
  [
    'src/modules/share/adapters/supabase/records.ts',
    relations,
    'publishedVersionReference',
  ],
  [
    'src/modules/tracker/adapters/job-context.ts',
    relations,
    'jobResumeOwner,jobResumeReference',
  ],
]

export function relationConsumers(access: Access[]) {
  return access
    .filter(({ to }) => to === relations || to === reports)
    .map(({ from, to, symbols }) => [from, to, symbols.join(',')])
    .sort(([a], [b]) => a.localeCompare(b))
}
