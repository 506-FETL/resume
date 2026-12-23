import { log, table } from 'node:console'
import { relative } from 'node:path'
import { readFileSync, readdirSync } from 'node:fs'
import { accessKey, compareAccess, controlled } from './public-access.ts'
import { describeBoundaries, describeHosts } from './cohesion.ts'
import { readGraph } from './import-graph.ts'

const { files, access } = readGraph()

// 提供逐项复核的资料，不自动接受新依赖或重写授权。
function reportChanges() {
  const base = 'scripts/architecture/capabilities/'
  const existing = new Map<string, string>()

  for (const name of readdirSync(base, {
    recursive: true,
    encoding: 'utf8',
  }).sort()) {
    if (!name.endsWith('.tsv')) continue

    for (const row of readFileSync(base + name, 'utf8')
      .trimEnd()
      .split(/\r?\n/)
      .slice(1))
      existing.set(row, name)
  }

  const { added, unused } = compareAccess(existing.keys(), access)

  if (!added.length && !unused.length) {
    log('没有待复核的能力变更。业务规则和写入结果仍需按场景审查。')

    return
  }

  const locations = new Map<string, string[]>()
  const pending = new Set(added)

  for (const item of access.filter(controlled)) {
    const row = accessKey(item)

    if (!pending.has(row)) continue

    locations.set(row, [
      ...(locations.get(row) ?? []),
      item.from + ':' + item.line,
    ])
  }

  log('请核对调用目的和职责归属。下列内容只展示差异，不修改授权。')

  for (const row of unused.sort()) log(base + existing.get(row), '\n-' + row)

  for (const row of added.sort()) {
    const [, area, owner, layer] = row.split('\t')[0].split('/')

    const dir =
      area === 'composition'
        ? 'consumers/'
        : layer === 'adapters'
          ? 'bindings/'
          : ''

    log(
      base + dir + owner + '.tsv',
      locations.get(row)?.join(', '),
      '\n+' + row,
    )
  }
}

const impact = process.argv.indexOf('--impact')

if (impact >= 0) reportImpact(process.argv[impact + 1])
else if (process.argv.includes('--changes')) reportChanges()
else reportOverview()

// 从规则或写入点往回找第一个宿主。避免沿着路由和总入口列出整个应用。
function reportImpact(input?: string) {
  const target = input && relative(process.cwd(), input).replaceAll('\\', '/')

  if (!target || !files.has(target))
    throw new Error(
      '请在 --impact 后指定源码文件，例如 src/modules/resume/domain/field-merge.ts',
    )

  const imports = new Map<string, typeof access>()

  for (const item of access) {
    const incoming = imports.get(item.to) ?? []

    incoming.push(item)
    imports.set(item.to, incoming)
  }

  const paths = new Map<string, string[]>([[target, []]])
  const hosts = new Map<string, string[]>()
  const types = new Set<string>()

  for (const [file, path] of paths) {
    for (const { from, kind, symbols, line } of imports.get(file) ?? []) {
      const at = from + ':' + line

      if (
        kind === 'type' ||
        symbols.every((s) => /^(?:export )?type /.test(s))
      ) {
        if (file === target) types.add(at)

        continue
      }
      if (paths.has(from) || hosts.has(from)) continue

      const step = at + (kind === 'dynamic' ? ' (按需)' : '')
      const next = [step, ...path]

      if (/^src\/(?:modules|composition)\//.test(from)) paths.set(from, next)
      else hosts.set(from, next)
    }
  }

  log('审查目标', target)

  for (const path of hosts.values()) log([...path, target].join(' → '))

  if (!hosts.size) log('未找到静态可追踪的运行入口。')
  if (types.size) log('直接类型引用', [...types].join('、'))

  log(
    '每个宿主只列一条最短引用链。请另查实际写入、间接调用、数据库触发器和失败恢复。',
  )
}

function reportOverview() {
  const entries = describeBoundaries(files, access, (file) =>
    readFileSync(file, 'utf8'),
  )

  const hosts = describeHosts(access)

  if (process.argv.includes('--details')) {
    const permissions = access
      .filter(controlled)
      .map((item) => ({ ...item, grant: accessKey(item) }))

    log(JSON.stringify({ entries, hosts, permissions }, null, 2))
  } else if (process.argv.includes('--json')) {
    log(JSON.stringify(entries, null, 2))
  } else {
    const bindings = entries.filter((entry) =>
      entry.file.startsWith('src/composition/'),
    )

    const contracts = entries.filter((entry) =>
      /^src\/modules\/[^/]+\/contracts\//.test(entry.file),
    )

    log(
      '装配入口',
      bindings.length,
      '仅转导出',
      bindings.filter((entry) => entry.forwardingOnly).length,
    )

    const forwards = entries.filter((entry) => entry.forwardingOnly)

    log('全图纯转导入口', forwards.length, '多域运行时宿主', hosts.length)

    table(
      hosts
        .slice(0, 10)
        .map(({ file, domains }) => ({ 文件: file, 领域: domains.join(', ') })),
    )

    for (const entry of forwards) {
      if (!entry.consumers)
        log('图内无消费者，需核对构建和脚本入口', entry.file)
    }

    log('按外部领域数、消费文件数列出契约和装配的复审顺序')

    for (const group of [contracts, bindings]) {
      table(
        group.slice(0, 10).map((entry) => ({
          文件: entry.file,
          外部领域: entry.externalDomains.join(', '),
          宿主功能: entry.hostFeatures.length,
          消费文件: entry.consumers,
          使用符号: entry.used.length,
          运行依赖: entry.runtimeSources.length,
          加载: entry.loading.join(', '),
        })),
      )
    }

    for (const entry of entries) {
      if (entry.unusedForwards.length)
        log(
          '核对无直接使用者的转导出',
          entry.file,
          entry.unusedForwards.join(', '),
        )
    }
  }
}
