import { readFileSync, readdirSync } from 'node:fs'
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

// 仅同一功能内的已审读纯契约可以换文件。混合导入和未列出的符号仍精确授权。
const pureContracts = new Map([
  [
    'src/modules/resume/contracts/identity.ts',
    ['isCloudResumeId', 'isOfflineResumeId', 'isResumeNotFoundError'],
  ],
  ['src/modules/resume/contracts/catalog.ts', ['RESUME_LIBRARY_PAGE_SIZE']],
  [
    'src/modules/resume/contracts/fields.ts',
    ['DEFAULT_ORDER', 'FORM_DATA_KEYS'],
  ],
  ['src/modules/resume/contracts/history-list.ts', ['HISTORY_PAGE_SIZE']],
  [
    'src/modules/resume/contracts/schema/visibility/index.ts',
    ['DEFAULT_VISIBILITY'],
  ],
  [
    'src/modules/resume/contracts/schema/resume-type.ts',
    ['normalizeResumeType', 'RESUME_TYPES'],
  ],
  [
    'src/modules/template/contracts/catalog-keys.ts',
    ['exampleKey', 'templateKey', 'catalogQueryKey'],
  ],
  ['src/modules/tracker/contracts/errors.ts', ['getTrackerErrorMessage']],
  ['src/modules/share/contracts/management.ts', ['SHARE_PAGE_SIZE']],
])

// 同域装配只在当前功能目录复用类型和已核实的读取。跨域、动态加载、写入与转导出仍逐文件审查。
const documentReads = new Map([
  [
    'src/modules/resume/domain/snapshot.ts',
    ['hasPersistedAppearance', 'mapSourceToPersistedSnapshot'],
  ],
  [
    'src/modules/resume/adapters/automerge/document/read-snapshot.ts',
    ['readAutomergeSnapshot'],
  ],
  [
    'src/modules/resume/adapters/automerge/shared/types.ts',
    ['CollaborationDocumentLoadError'],
  ],
])

function contractScope({ from, to, kind, symbols }: Access) {
  const feature = /^src\/composition\/([^/]+)\/[^/]+\//.exec(from)

  if (feature && feature[1] === to.split('/')[2] && symbols.length) {
    if (kind === 'type' && symbols.every((name) => /^type [\w$]+$/.test(name)))
      return feature[0]

    const allowed = pureContracts.get(to) ?? documentReads.get(to)

    if (
      kind === 'static' &&
      allowed &&
      symbols.every((name) => allowed.includes(name))
    )
      return feature[0]
  }

  if (!symbols.length || !/^src\/modules\/[^/]+\/contracts\//.test(to)) return

  if (kind === 'type') {
    if (!symbols.every((name) => /^type [\w$]+$/.test(name))) return
  } else {
    const approved = pureContracts.get(to)

    if (
      kind !== 'static' ||
      !approved ||
      !symbols.every((name) => approved.includes(name))
    )
      return
  }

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
    contractScope(item) ?? from,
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

export const registryRoot = 'scripts/architecture/capabilities/'

export function capabilityFile(row: string) {
  const [, area, owner, layer] = row.split('\t')[0].split('/')

  const directory =
    area === 'composition'
      ? 'consumers/'
      : layer === 'adapters'
        ? 'bindings/'
        : ''

  return directory + owner + '.tsv'
}

export function readCapabilities() {
  const rows = new Map<string, string>()

  for (const name of readdirSync(registryRoot, {
    recursive: true,
    encoding: 'utf8',
  }).sort()) {
    if (!name.endsWith('.tsv')) continue

    const entries = readFileSync(registryRoot + name, 'utf8')
      .trimEnd()
      .split(/\r?\n/)
      .slice(1)

    for (const row of entries) {
      if (name !== capabilityFile(row))
        throw new Error('授权归属错误 ' + name + ' ' + row)
      if (rows.has(row)) throw new Error('重复授权 ' + name + ' ' + row)

      rows.set(row, name)
    }
  }

  return rows
}
