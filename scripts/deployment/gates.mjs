import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join, posix } from 'node:path'
import ts from 'typescript'

export function requireState(ok, message) {
  if (!ok) throw new Error(message)
}

export function hash(value) {
  return createHash('sha256').update(value).digest('hex')
}

export function databaseFiles(directory = 'supabase/migrations') {
  const files = readdirSync(directory)
    .filter((name) => name.endsWith('.sql'))
    .sort()

  const seen = new Set()

  return files.map((file) => {
    const match = /^(\d{14})_(.+)\.sql$/.exec(file)

    requireState(match && !seen.has(match[1]), '迁移名称或版本重复 ' + file)
    seen.add(match[1])

    return {
      version: match[1],
      name: match[2],
      file,
      digest: hash(readFileSync(join(directory, file))),
    }
  })
}

export function ledgerDigest(rows) {
  return hash(
    JSON.stringify(
      rows.map(({ version, name, digest }) => [version, name, digest]),
    ),
  )
}

export function pendingFiles(files, rows, base, expected) {
  const past = base.count

  requireState(
    past > 0 && rows.length >= past && rows.length <= files.length,
    '迁移历史缺失或远端多出版本',
  )

  requireState(
    ledgerDigest(files.slice(0, past)) === base.files,
    '已执行的迁移文件被改写',
  )

  requireState(
    ledgerDigest(rows.slice(0, past)) === base.ledger,
    '远端已执行语句与发布记录不同',
  )

  for (const [i, row] of rows.entries()) {
    requireState(
      row.version === files[i].version &&
        row.name === files[i].name &&
        /^[a-f0-9]{64}$/.test(row.digest),
      '远端迁移版本、名称或语句异常',
    )

    if (i >= past)
      requireState(
        row.digest === expected?.[i]?.digest,
        '新迁移执行语句与隔离升级不一致',
      )
  }

  return files.slice(rows.length).map((x) => x.file)
}

// 静态检查拦截常见破坏性语句。旧协议兼容性仍由 PR 审查与隔离升级验证。
export function checkMigration(sql) {
  const normalized = sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\s+/g, ' ')

  const destructive =
    /\b(drop|truncate|revoke|rename|grant)\b|\balter column\b|\bdelete from\b|\bupdate [^;]+? set\b|\bdisable row level security\b/i

  requireState(
    !destructive.test(normalized),
    '涉及破坏性写入或权限变更，须在独立维护窗口处理',
  )
}

export function verifyDryRun(plan, pending) {
  requireState(
    plan.dryRun === true &&
      Array.isArray(plan.migrations) &&
      Array.isArray(plan.roles) &&
      plan.roles.length === 0 &&
      Array.isArray(plan.seeds) &&
      plan.seeds.length === 0,
    '迁移预演异常',
  )

  const files = plan.migrations.map((item) =>
    posix.basename(
      typeof item === 'string'
        ? item
        : (item.path ?? item.file ?? item.name ?? ''),
    ),
  )

  requireState(
    JSON.stringify(files) === JSON.stringify(pending),
    '预演清单与批准的迁移不符',
  )
}

export function functionTree(slug, read) {
  const files = new Map()

  function visit(path) {
    if (files.has(path)) return

    requireState(
      path.startsWith('supabase/functions/') && path.endsWith('.ts'),
      '函数依赖超出可校验范围',
    )

    const source = read(path)

    files.set(path, hash(source))

    // Supabase 回读的函数包不包含 import type 指向的纯类型文件。
    const js = ts.transpileModule(source, {
      compilerOptions: {
        target: ts.ScriptTarget.ESNext,
        module: ts.ModuleKind.ESNext,
      },
    }).outputText

    for (const { fileName } of ts.preProcessFile(js, true, true)
      .importedFiles) {
      if (/^(https:|npm:|jsr:|node:)/.test(fileName)) continue

      requireState(fileName.startsWith('.'), '不支持的函数依赖 ' + fileName)
      visit(posix.join(posix.dirname(path), fileName))
    }
  }

  visit('supabase/functions/' + slug + '/index.ts')

  return hash(JSON.stringify([...files].sort()))
}

export function inventory(read) {
  const config = read('supabase/config.toml')

  const names = [
    ...config.matchAll(
      /^\[functions\.([a-z0-9-]+)\]\s*\nverify_jwt\s*=\s*(true|false)\s*$/gm,
    ),
  ]

  requireState(
    names.length > 0 && names.length === config.split('[functions.').length - 1,
    '函数清单或鉴权配置无法解析',
  )

  return Object.fromEntries(
    names.map(([, slug, jwt]) => [
      slug,
      { tree: functionTree(slug, read), jwt: jwt === 'true' },
    ]),
  )
}

export function edgePlan(before, after, live) {
  const names = Object.keys(after).sort()

  const same = (items) =>
    JSON.stringify(Object.keys(items).sort()) === JSON.stringify(names)

  requireState(
    names.length && same(before) && same(live),
    '函数增删须先独立审核',
  )

  const pending = []

  for (const slug of names) {
    const old = before[slug],
      next = after[slug],
      actual = live[slug]

    requireState(
      typeof old.jwt === 'boolean' && next.jwt === old.jwt,
      '函数鉴权变更须单独审核 ' + slug,
    )

    requireState(
      actual.status === 'ACTIVE' &&
        Number.isInteger(actual.version) &&
        actual.version >= old.version &&
        /^[a-f0-9]{64}$/.test(actual.bundle),
      '函数状态异常 ' + slug,
    )

    const prior = old.tree === actual.tree && old.jwt === actual.jwt
    const matched = next.tree === actual.tree && next.jwt === actual.jwt

    if (prior) {
      requireState(
        actual.version === old.version && actual.bundle === old.bundle,
        '函数存在未登记部署 ' + slug,
      )

      if (!matched) pending.push(slug)
    } else {
      requireState(
        matched && actual.version > old.version,
        '函数源码偏离已知版本 ' + slug,
      )
    }
  }

  return pending
}

export const domains = [
  'www.506resume.cc',
  '506resume.cc',
  '506resume.vercel.app',
]

export function checkOrigin({ sha, head, ref, repo, event, mode, result }) {
  requireState(
    repo === '506-FETL/resume' &&
      ref === 'refs/heads/main' &&
      /^[0-9a-f]{40}$/.test(sha) &&
      sha === head &&
      result === 'success',
    'CI、分支或提交不符合生产发布条件',
  )

  requireState(
    event === 'push'
      ? mode === 'release'
      : event === 'workflow_dispatch' && ['resume', 'rollback'].includes(mode),
    '触发方式不允许发布',
  )
}

export function promotionState(aliases, before, candidate) {
  requireState(
    aliases.length === domains.length &&
      before &&
      candidate &&
      before !== candidate,
    '生产域名检查不完整',
  )

  if (aliases.every((id) => id === candidate)) return 'promoted'
  if (aliases.every((id) => id === before)) return 'waiting'

  throw new Error('生产域名指向不一致或其他版本，停止自动操作')
}

export function validateProject(project, org, id) {
  requireState(
    project.id === id &&
      project.accountId === org &&
      project.autoAssignCustomDomains === false &&
      project.nodeVersion === '24.x' &&
      project.ssoProtection?.deploymentType === 'all_except_custom_domains',
    '项目、Node、访问保护或自动域名分配设置不符',
  )
}

export function checkCandidate(deployment, project, sha) {
  requireState(
    deployment.projectId === project &&
      deployment.target === 'production' &&
      deployment.readyState === 'READY' &&
      deployment.meta?.releaseSha === sha &&
      /^dpl_[a-zA-Z0-9]+$/.test(deployment.id) &&
      /^[a-z0-9-]+\.vercel\.app$/.test(deployment.url),
    '候选产物的项目、提交或状态不符',
  )
}

export function verifyBusiness({
  cards,
  history,
  receipts,
  conversations,
  messages,
}) {
  const one = (items, field) =>
    Array.isArray(items) &&
    items.length > 0 &&
    items.every((item) => Number.isSafeInteger(item[field]))

  requireState(one(cards, 'settings_revision'), '需要带设置修订号的测试分享')

  requireState(
    one(history?.items, 'version_no') &&
      Array.isArray(receipts) &&
      receipts.every(
        (row) =>
          typeof row.operation_id === 'string' &&
          typeof row.still_current === 'boolean',
      ),
    '历史版本或恢复回执不符',
  )

  requireState(
    one(conversations, 'metadata_revision') && one(messages, 'revision'),
    '助手会话或消息无法验证',
  )
}
