import { execFileSync } from 'node:child_process'
import { isDeepStrictEqual } from 'node:util'
import {
  existsSync,
  readdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { progress } from './watch.mjs'
import {
  databaseFiles,
  edgePlan,
  functionTree,
  inventory,
  ledgerDigest,
  pendingFiles,
  requireState,
  verifyDryRun,
} from './gates.mjs'

export const ledgerQuery =
  "select version,name,encode(sha256(convert_to(to_json(statements)::text,'UTF8')),'hex') as digest from supabase_migrations.schema_migrations order by version"

export function command(binary, args, env = {}, cwd = process.cwd()) {
  const { PATH, HOME, RUNNER_TEMP } = process.env

  const readOnly =
    binary === 'supabase' &&
    (['list', 'download', 'query'].includes(args[1]) ||
      args.includes('--dry-run'))

  try {
    return execFileSync(binary, args, {
      cwd,
      env: { PATH, HOME, RUNNER_TEMP, CI: 'true', ...env },
      encoding: 'utf8',
      timeout: readOnly ? 60_000 : 600_000,
      killSignal: 'SIGKILL',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 32 * 1024 * 1024,
    }).trim()
  } catch (error) {
    // 只输出固定分类。命令参数和 stderr 可能含连接串、令牌或数据库记录。
    const label =
      binary === 'supabase' && ['db', 'functions', 'branches'].includes(args[0])
        ? args.slice(0, 2).join(' ')
        : args[0]

    let reason = '请先核对实际状态'

    if (error.code === 'ETIMEDOUT') reason = '请求超时，请先核对实际状态'
    else if (
      /size_limit_exceeded|payload too large|entity too large/i.test(
        error.stderr,
      )
    )
      reason = '上传文件超过平台上限'
    else if (/too_many_files/i.test(error.stderr))
      reason = '上传文件数超过平台上限'
    else if (/unauthorized|forbidden|invalid.token/i.test(error.stderr))
      reason = '请核对凭据及项目权限'

    throw new Error(binary + ' ' + label + ' 未完成，' + reason)
  }
}

export function linkProduction(env) {
  const ref = env.SUPABASE_PROJECT_REF

  requireState(/^[a-z]{20}$/.test(ref), '生产 Supabase 目标无效')

  // 首次 link 返回的环境可能仍是 unverified，必须再读取默认分支确认。
  const linked = JSON.parse(
    command(
      'supabase',
      ['link', '--project-ref', ref, '--yes', '--output-format', 'json'],
      { SUPABASE_ACCESS_TOKEN: env.SUPABASE_ACCESS_TOKEN },
    ),
  )

  verifyLink(linked, ref, remoteCLI(env)(['branches', 'list']))
}

export function verifyLink(linked, ref, project) {
  const defaults = project?.branches?.filter(
    (branch) => branch.is_default === true,
  )

  requireState(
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

export function remoteCLI(env) {
  const ref = env.SUPABASE_PROJECT_REF

  requireState(/^[a-z]{20}$/.test(ref), '生产 Supabase 目标无效')

  // CLI 用项目令牌申请临时登录角色，不把长期数据库密码交给 runner。
  const credentials = { SUPABASE_ACCESS_TOKEN: env.SUPABASE_ACCESS_TOKEN }

  return (args, cwd) => {
    const result = JSON.parse(
      command(
        'supabase',
        [...args, '--remote=' + ref, '--output-format', 'json'],
        credentials,
        cwd,
      ),
    )

    if (
      args[1] === 'query' &&
      args.includes('--read-only') &&
      Array.isArray(result)
    )
      return { rows: result }
    // 3.4.0 的只读 SQL 仅返回 rows。临时目录下载包会标为 unverified，
    // 仅接受指向已在原目录确认过的项目的包，并在下载前后重新读取函数版本。
    if (args[1] === 'query') {
      requireState(
        args.includes('--read-only') && Array.isArray(result.rows),
        '未返回只读查询数据',
      )
    } else if (args[1] === 'download') {
      requireState(
        result.project_ref === ref && result.target?.project_ref === ref,
        '下载项目不一致',
      )
    } else {
      requireState(
        result.target?.project_ref === ref &&
          result.target.environment === 'production',
        'Supabase 返回的目标不符',
      )
    }

    return result
  }
}

export function functionVersions(entries, read) {
  return Object.fromEntries(
    entries.map((fn) => {
      const slug = fn.slug

      requireState(
        /^[a-z0-9-]+$/.test(slug) &&
          fn.entrypoint_path?.endsWith('/' + slug + '/index.ts') &&
          !fn.import_map,
        'Edge 入口或导入映射异常',
      )

      return [
        slug,
        {
          tree: functionTree(slug, read),
          jwt: fn.verify_jwt,
          version: fn.version,
          bundle: fn.ezbr_sha256,
          status: fn.status,
        },
      ]
    }),
  )
}

// 同次发布只复用已读回的同一份包。入口、版本、摘要或鉴权变化都须重新下载。
function bundleKey(fn) {
  return [
    fn.id,
    fn.version,
    fn.ezbr_sha256,
    fn.entrypoint_path,
    fn.import_map,
    fn.verify_jwt,
    fn.status,
  ]
}

export function readFunctions(remote, only, cache = new Map()) {
  const directory = mkdtempSync(join(tmpdir(), 'gresume-verify-'))

  try {
    const list = () =>
      remote(['functions', 'list']).functions.filter(
        (fn) => !only || fn.slug === only,
      )

    progress('读取线上函数清单')

    const first = list()

    requireState(
      first.length > 0 &&
        new Set(first.map((fn) => fn.slug)).size === first.length,
      '函数列表为空或有重复项',
    )

    const live = {}
    const keys = new Map()
    let reused = 0

    for (const fn of first) {
      requireState(/^[a-z0-9-]+$/.test(fn.slug), '函数名异常')

      requireState(
        fn.status === 'ACTIVE' &&
          /^[a-f0-9]{64}$/.test(fn.ezbr_sha256) &&
          Number.isInteger(fn.version) &&
          typeof fn.verify_jwt === 'boolean',
        '线上函数状态或摘要异常 ' + fn.slug,
      )

      const key = bundleKey(fn)

      keys.set(fn.slug, key)

      const prior = cache.get(fn.slug)

      if (prior && isDeepStrictEqual(prior.key, key)) {
        live[fn.slug] = prior.value
        reused++
        continue
      }

      progress('下载并核对函数 ' + fn.slug)

      const folder = mkdtempSync(join(directory, 'function-'))

      // 同一个 shared 文件在部分成功的两份线上包中可能不是同一版。
      remote(['functions', 'download', fn.slug, '--use-api'], folder)

      Object.assign(
        live,
        functionVersions([fn], (path) =>
          readFileSync(join(folder, path), 'utf8'),
        ),
      )
    }

    progress(
      `复核函数清单与包摘要，下载 ${first.length - reused}，复用 ${reused}`,
    )

    const after = list()

    requireState(
      after.length === first.length &&
        isDeepStrictEqual(
          keys,
          new Map(after.map((fn) => [fn.slug, bundleKey(fn)])),
        ),
      '读取期间函数已被替换',
    )

    for (const [slug, key] of keys) cache.set(slug, { key, value: live[slug] })

    return live
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
}

export function snapshot(files, rows, functions) {
  return {
    count: files.length,
    latest: files.at(-1).version,
    files: ledgerDigest(files),
    ledger: ledgerDigest(rows),
    functions,
  }
}

export function backend(remote, base, rehearsal) {
  const cache = new Map()
  const files = databaseFiles()
  const target = inventory((path) => readFileSync(path, 'utf8'))

  const entries = readdirSync('supabase/functions').filter((name) =>
    existsSync('supabase/functions/' + name + '/index.ts'),
  )

  requireState(
    isDeepStrictEqual(entries.sort(), Object.keys(target).sort()),
    '函数目录与 config.toml 不一致',
  )

  const rows = () => remote(['db', 'query', '--read-only', ledgerQuery]).rows

  const plan = () => {
    progress('核对数据库迁移账本')

    const ledger = rows()
    const pending = pendingFiles(files, ledger, base, rehearsal.rows)

    progress('预演待执行的数据库迁移')
    verifyDryRun(remote(['db', 'push', '--dry-run', '--skip-vault']), pending)

    return { ledger, pending }
  }

  function inspect() {
    const db = plan()
    const live = readFunctions(remote, undefined, cache)
    const functions = edgePlan(base.functions, target, live)

    return { ...db, functions, live }
  }

  function verify() {
    const state = inspect()

    requireState(
      state.pending.length === 0 && state.functions.length === 0,
      '数据库或 Edge 仍有未完成变更',
    )

    return snapshot(files, state.ledger, state.live)
  }

  async function upgrade(state, checkpoint) {
    if (state.pending.length) {
      requireState(
        JSON.stringify(plan().pending) === JSON.stringify(state.pending),
        '迁移预演已变化',
      )

      await checkpoint('database')
      progress('应用数据库迁移', 'long')
      remote(['db', 'push', '--skip-vault', '--yes'])
      requireState(plan().pending.length === 0, '迁移未完成，禁止更新 Edge')
    }

    for (const slug of state.functions) {
      await checkpoint('edge-' + slug)
      progress('部署函数 ' + slug, 'long')
      remote(['functions', 'deploy', slug, '--use-api', '--yes'])

      cache.delete(slug)

      const current = readFunctions(remote, slug, cache)

      requireState(
        edgePlan(
          { [slug]: base.functions[slug] },
          { [slug]: target[slug] },
          current,
        ).length === 0,
        '函数发布未生效 ' + slug,
      )
    }
  }

  return { inspect, verify, upgrade }
}
