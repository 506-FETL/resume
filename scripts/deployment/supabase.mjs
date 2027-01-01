import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  readFileSync,
  readdirSync,
  existsSync,
  mkdtempSync,
  writeFileSync,
  rmSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { posix } from 'node:path'
import { syncTemplateAssets } from '../templates/sync-template-assets.mjs'
import { changes, promote } from '../templates/promotion.mjs'
import {
  preview,
  readCatalog,
  readImage,
} from '../templates/public-catalog.mjs'
import { checkPending } from './migration-policy.mjs'
import { migrationFiles } from './migrations.mjs'
import { checkMain, git } from './git.mjs'

export function verifyDryRun(plan, pending) {
  assert(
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

  assert.deepEqual(files, pending, '预演清单与批准的迁移不符')
}

export function verifyLink(linked, ref, project) {
  const defaults = project?.branches?.filter(
    (branch) => branch.is_default === true,
  )

  assert(
    linked.project_ref === ref &&
      linked.target?.project_ref === ref &&
      ['production', 'unverified'].includes(linked.target.environment) &&
      project?.target?.project_ref === ref &&
      project.target.environment === 'production' &&
      defaults?.length === 1 &&
      defaults[0].project_ref === ref &&
      defaults[0].parent_project_ref === ref,
    'Supabase 未确认生产项目',
  )
}

const env = process.env
const ref = env.SUPABASE_PROJECT_REF

// CLI 的原始错误可能携带数据库连接串或业务记录。
function cli(...args) {
  const { PATH, HOME, SUPABASE_ACCESS_TOKEN } = env

  assert(SUPABASE_ACCESS_TOKEN && /^[a-z]{20}$/.test(ref), '缺少 Supabase 配置')

  try {
    const raw = execFileSync('supabase', [...args, '--output-format', 'json'], {
      env: { PATH, HOME, SUPABASE_ACCESS_TOKEN, CI: 'true' },
      encoding: 'utf8',
      stdio: 'pipe',
    })

    if (args[0] !== 'storage') return JSON.parse(raw)
  } catch {
    throw new Error(
      'Supabase ' + args.slice(0, 2).join(' ') + ' 失败，请核对生产状态',
    )
  }
}

function remote(...args) {
  const result = cli(...args, '--remote=' + ref)

  if (args[1] === 'query') {
    const rows = Array.isArray(result) ? result : result.rows

    assert(Array.isArray(rows), '迁移记录无效')

    return rows
  }

  assert(
    result.target?.project_ref === ref &&
      result.target.environment === 'production',
    'Supabase 返回的项目不符',
  )

  return result
}

export function pendingFiles(files, rows) {
  assert(
    rows.length &&
      rows.length <= files.length &&
      rows.every(
        ({ version, name }, i) => files[i] === version + '_' + name + '.sql',
      ),
    '线上迁移与仓库分叉，先找回原始 SQL',
  )

  return files.slice(rows.length)
}

export function edgePlan(paths, slugs) {
  const changed = new Set(paths.map((path) => path.split('/')[2]))

  for (const name of changed)
    assert(name === 'shared' || slugs.includes(name), '函数增删须单独审核')

  return slugs.filter((name) => changed.has('shared') || changed.has(name))
}

function inventory() {
  const config = readFileSync('supabase/config.toml', 'utf8')

  const jwt = Object.fromEntries(
    [
      ...config.matchAll(
        /^\[functions\.([a-z0-9-]+)\]\s*\nverify_jwt\s*=\s*(true|false)\s*$/gm,
      ),
    ].map(([, slug, value]) => [slug, value === 'true']),
  )

  const slugs = readdirSync('supabase/functions').filter((slug) =>
    existsSync('supabase/functions/' + slug + '/index.ts'),
  )

  assert(
    slugs.length &&
      slugs.length === Object.keys(jwt).length &&
      slugs.every((slug) => slug in jwt),
    '函数入口与鉴权配置不符',
  )

  return { slugs, jwt }
}

export function checkFunctions(list, { slugs, jwt }) {
  assert(Array.isArray(list) && list.length === slugs.length, '函数清单不符')

  for (const slug of slugs) {
    const fn = list.find((item) => item.slug === slug)

    assert(
      fn?.status === 'ACTIVE' &&
        fn.verify_jwt === jwt[slug] &&
        Number.isSafeInteger(fn.version) &&
        fn.version > 0,
      '函数版本、状态或鉴权不符 ' + slug,
    )

    process.stdout.write(slug + ' v' + fn.version + '\n')
  }
}

export function database(call = remote, guard = checkMain) {
  const files = migrationFiles()

  const applied = () =>
    call(
      'db',
      'query',
      '--read-only',
      'select version,name from supabase_migrations.schema_migrations order by version',
    )

  const pending = pendingFiles(files, applied())

  verifyDryRun(call('db', 'push', '--dry-run', '--skip-vault'), pending)

  checkPending(pending, env.GITHUB_SHA, env.SUPABASE_MAINTENANCE_APPROVAL)

  process.stdout.write('待执行迁移 ' + pending.length + '\n')

  if (!pending.length) return

  guard()
  call('db', 'push', '--skip-vault', '--yes')
  assert(!pendingFiles(files, applied()).length, '迁移未完成，停止更新函数')
}

function withFile(data, send) {
  const dir = mkdtempSync(posix.join(tmpdir(), 'template-release-'))
  const file = posix.join(dir, 'resource')

  try {
    writeFileSync(file, data)
    send(file)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function upload(path, mime, bytes) {
  checkMain()

  withFile(bytes, (file) =>
    cli(
      'storage',
      'cp',
      '--remote=' + ref,
      '--yes',
      '--content-type',
      mime,
      '--cache-control',
      'max-age=31536000',
      file,
      'ss:///' + path,
    ),
  )
}

async function templates() {
  const file = 'scripts/templates/catalog.json'
  const sha = env.BASE_SHA

  assert(
    /^[a-f0-9]{40}$/.test(sha) && ref === 'bitxrpdtlohlnywgusfw',
    '模板发布目标或基线错误',
  )

  const previous = git('ls-tree', '--name-only', sha, '--', file)
    ? JSON.parse(git('show', sha + ':' + file))
    : {}

  const pins = JSON.parse(readFileSync(file, 'utf8'))
  const ids = changes(previous, pins)

  process.stdout.write('模板清单变更 ' + ids.length + ' 套\n')

  if (!ids.length) return

  const api = 'https://' + ref + '.supabase.co'
  const selected = Object.fromEntries(ids.map((id) => [id, pins[id]]))

  await promote({
    base: previous,
    pins: selected,
    source: await readCatalog(
      preview,
      env.SUPABASE_PREVIEW_PUBLISHABLE_KEY,
      ids,
    ),
    current: () => readCatalog(api, env.SUPABASE_PUBLISHABLE_KEY, ids),
    read: (side, hash, mime, uploaded) =>
      readImage(side === 'source' ? preview : api, hash, mime, uploaded),
    upload,
    commit(pack) {
      checkMain()

      const sql = readFileSync('scripts/templates/publish-catalog.sql', 'utf8')
      const data = Buffer.from(JSON.stringify(pack)).toString('base64')

      withFile(sql.replace('__BUNDLE__', data), (path) =>
        cli('db', 'query', '--remote=' + ref, '--yes', '--file', path),
      )
    },
  })
}

if (import.meta.main) {
  const step = process.argv[2]
  const functions = inventory()

  const inspect = () =>
    checkFunctions(remote('functions', 'list').functions, functions)

  checkMain()

  if (step === 'database') {
    verifyLink(
      cli('link', '--project-ref', ref, '--yes'),
      ref,
      remote('branches', 'list'),
    )

    inspect()
    database()

    await syncTemplateAssets({
      api: 'https://' + ref + '.supabase.co',
      query: (sql) => remote('db', 'query', '--read-only', sql),
      upload,
    })
  } else if (step === 'templates') {
    await templates()
  } else {
    assert(
      step === 'edge' && /^[a-f0-9]{40}$/.test(env.BASE_SHA),
      '缺少正式提交基线',
    )

    const args = ['--no-renames', '--name-only', '-z', env.BASE_SHA, 'HEAD']
    const diff = git('diff', ...args, '--', 'supabase/functions/')
    const names = edgePlan(diff.split('\0').filter(Boolean), functions.slugs)

    process.stdout.write('待部署函数 ' + names.length + '\n')

    if (names.length) {
      remote('functions', 'deploy', ...names, '--use-api', '--yes')
      inspect()
    }
  }
}
