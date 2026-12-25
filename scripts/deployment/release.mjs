import { progress } from './watch.mjs'
import { isDeepStrictEqual } from 'node:util'
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import {
  checkOrigin,
  checkMigration,
  databaseFiles,
  domains,
  promotionState,
  requireState,
} from './gates.mjs'
import { github, vercel } from './platforms.mjs'
import { backend, remoteCLI, command, linkProduction } from './supabase.mjs'
import { rehearse } from './rehearse.mjs'
import { business, verifySite } from './verify.mjs'

export async function release(ctx) {
  const { git, site, origin, bootstrap, mode, run } = ctx

  async function guard() {
    checkOrigin({ ...origin, mode, head: await git.head() })
    await site.project()
  }

  progress('核对主分支、正式项目和上次发布记录')
  await guard()

  const last = await git.latest()
  const unfinished = last && last.phase !== 'complete'

  const continuing = unfinished && mode === 'release'

  if (continuing) {
    // 只接管在切换域名前中断、后端源码未变化的新 main。提升回执未知时仍需人工核实。
    requireState(
      last.operation === 'release' &&
        last.sha !== origin.sha &&
        last.target?.sha === last.sha &&
        last.target.marker?.sha === last.sha &&
        /^(?:database|edge-[a-z0-9-]+)$/.test(last.phase),
      '有未决的生产发布，须先核对并恢复',
    )

    await git.checkBackendSource(last.sha, origin.sha)

    requireState(
      promotionState(await site.aliases(), last.before.id, last.target.id) ===
        'waiting',
      '未决发布的域名已变化，请核对并恢复',
    )
  }

  requireState(
    mode !== 'resume' || (unfinished && last.operation === 'release'),
    '没有可恢复的未决发布',
  )

  requireState(
    !(
      mode === 'release' &&
      last?.operation === 'rollback' &&
      last.sha === origin.sha
    ),
    '同一提交已回退，请先合入修复',
  )

  const current = last ?? bootstrap
  let before = unfinished ? last.before : current.target
  let base = unfinished ? last.base : current.backend
  let target

  if (mode === 'rollback' && unfinished && last.operation === 'rollback') {
    target = last.target
    requireState(target.id === ctx.confirm, '恢复回退必须指定原回退目标')
  } else if (mode === 'rollback') {
    const previous = unfinished
      ? { target: last.before, backend: last.base }
      : current.previous

    requireState(
      previous &&
        current.backend &&
        isDeepStrictEqual(previous.backend, current.backend),
      '后端已变化或无已验证前版，禁止直接恢复前端',
    )

    before = current.target
    base = current.backend
    target = previous.target
    requireState(target.id === ctx.confirm, '需要指定上一份已验收的部署 ID')
  } else if (mode === 'resume') {
    target = last.target
    requireState(target.id === ctx.confirm, '需要指定待恢复的部署 ID')

    if (last.sha !== origin.sha) {
      const actual = promotionState(await site.aliases(), before.id, target.id)

      if (actual === 'promoted') {
        requireState(
          last.phase === 'promoting' && last.backend,
          '无法确认先前的提升',
        )

        await ctx.checkBusiness()
        await ctx.checkSite('https://' + domains[0], target.marker)
        before = target
        base = last.backend
      }

      // 新 main 只能接管已核实的操作，不能把旧产物提升为正式版本。
      target = await site.prepare({ sha: origin.sha, run })
    }
  } else {
    if (current.target.sha === origin.sha) {
      requireState(
        (await site.aliases()).every((id) => id === before.id),
        '重复发布时域名不一致',
      )

      return last?.operation === 'release' ? last.ledgerId : undefined
    }

    requireState(
      (await site.aliases()).every((id) => id === before.id),
      '正式站已偏离上次记录',
    )

    target = await site.prepare({ sha: origin.sha, run })
  }

  let operation = mode === 'resume' ? 'release' : mode
  const candidate = await site.candidate(target)

  const state = async () =>
    promotionState(await site.aliases(), before.id, target.id)

  const status = await state()

  requireState(
    status === 'waiting' ||
      mode === 'resume' ||
      (mode === 'rollback' && unfinished && last.operation === 'rollback'),
    '意外的域名变化',
  )

  let next

  async function record(phase) {
    progress('记录发布检查点 ' + phase)

    const id = await git.record({
      phase,
      operation,
      notesSha:
        unfinished && operation === 'release'
          ? (last.notesSha ?? last.sha)
          : undefined,
      before,
      base,
      target,
      backend: next,
      // 回退的起点是故障版，只用于恢复中断的回退，不能再次提升。
      previous:
        operation === 'release' ? { target: before, backend: base } : undefined,
    })

    // 保存检查点需要多次远端请求，期间 main 可能已合入下一次提交。
    if (phase !== 'complete')
      checkOrigin({ ...origin, mode, head: await git.head() })

    return id
  }

  const db = await ctx.database(base)

  async function promote() {
    await guard()
    requireState((await state()) === 'waiting', '验收期间生产域名发生变化')
    await record('promoting')

    try {
      progress(operation === 'rollback' ? '恢复上一份正式部署' : '切换生产域名')
      await site.promote(target)
    } catch {
      // 请求可能已生效。本次只回读，绝不自动重发提升请求。
      console.warn('提升回执未知，正在核对域名')
    }

    progress('回读全部生产域名')
    await site.waitForAliases(target)
    requireState((await state()) === 'promoted', '未确认全部域名')
  }

  async function verifyLive() {
    await ctx.checkSite('https://' + domains[0], target.marker)
    await ctx.checkBusiness()
  }

  if (mode === 'rollback') {
    progress('回读后端状态')
    next = await db.verify()
    requireState(isDeepStrictEqual(next, base), '后端已变化，禁止回退')
  } else if (status === 'waiting') {
    progress('检查后端变更范围')

    const plan = await db.inspect()

    if (continuing) {
      requireState(
        plan.pending.length === 0 && plan.functions.length === 0,
        '未决发布仍有后端变更，请核对后手动恢复',
      )
    } else if (mode !== 'resume') {
      requireState(
        plan.ledger.length === base.count &&
          isDeepStrictEqual(plan.live, base.functions),
        '未登记的后端变更',
      )
    }

    process.stdout.write(
      `待执行迁移 ${plan.pending.length}，待更新函数 ${plan.functions.length}\n`,
    )

    await guard()
    requireState((await state()) === 'waiting', '发布期间域名发生变化')

    if (plan.pending.length || plan.functions.length) {
      await record('prepared')
      await db.upgrade(plan, record)
    }

    progress('回读后端状态')
    next = await db.verify()
  } else {
    progress('回读后端状态')
    next = await db.verify()

    requireState(
      isDeepStrictEqual(next, last.backend),
      '已切换版本的后端无法核实',
    )
  }

  if (status === 'waiting') {
    await ctx.checkBusiness()

    if (mode !== 'rollback')
      await ctx.checkSite('https://' + domains[0], before.marker)

    progress('准备验收候选站')
    await ctx.checkSite(candidate, target.marker)

    progress('切换前复核后端')

    requireState(
      isDeepStrictEqual(await db.verify(), next),
      '验收期间后端发生变化',
    )

    await promote()
  }

  try {
    await verifyLive()
  } catch (error) {
    // 只处理已确认切换后的验收失败。域名混用、回执未知和后端变化均保留检查点。
    if (operation !== 'release' || !isDeepStrictEqual(base, next)) throw error

    await guard()

    const previousUrl = await site.candidate(before)

    await ctx.checkSite(previousUrl, before.marker)
    await ctx.checkBusiness()

    requireState(
      isDeepStrictEqual(await db.verify(), base),
      '后端已变化，禁止回退',
    )

    operation = 'rollback'

    const failed = target

    target = before
    before = failed
    await promote()
    await verifyLive()
  }

  progress('切换后复核后端')
  requireState(isDeepStrictEqual(await db.verify(), next), '切换后后端核对失败')
  requireState((await state()) === 'promoted', '正式验收后域名不一致')

  const ledgerId = await record('complete')

  if (operation === 'rollback' && mode !== 'rollback')
    throw new Error('正式验收失败，已自动回退并复验上一版')

  if (operation === 'release') return ledgerId
}

async function main(env) {
  const required = [
    'GH_TOKEN',
    'VERCEL_TOKEN',
    'VERCEL_ORG_ID',
    'VERCEL_PROJECT_ID',
    'VERCEL_AUTOMATION_BYPASS_SECRET',
    'SUPABASE_PROJECT_REF',
    'SUPABASE_ACCESS_TOKEN',
    'RELEASE_BASE_SHA',
    'RELEASE_BASE_DEPLOYMENT',
    'RELEASE_BASE_BACKEND',
    'SMOKE_EMAIL',
    'SMOKE_PASSWORD',
  ]

  requireState(
    env.GITHUB_ACTIONS === 'true' &&
      env.RUNNER_ENVIRONMENT === 'github-hosted' &&
      env.SUPABASE_AUTO_DEPLOY_DISABLED === 'true',
    '需要确认托管 runner 及 Supabase 已关闭自动发布',
  )

  for (const key of required)
    requireState(env[key]?.trim(), '缺少生产环境配置 ' + key)

  requireState(
    command('supabase', ['--version']) === '3.4.0' &&
      command('vercel', ['--version']) === '69.8.0' &&
      command('git', ['rev-parse', 'HEAD']) === env.GITHUB_SHA,
    '发布工具版本不符',
  )

  const origin = {
    sha: env.GITHUB_SHA,
    ref: env.GITHUB_REF,
    repo: env.GITHUB_REPOSITORY,
    event: env.GITHUB_EVENT_NAME,
    result: env.CI_RESULT,
  }

  const git = github(env)
  const site = vercel(env)

  const ledgerId = await release({
    origin,
    mode: env.RELEASE_MODE,
    run: env.GITHUB_RUN_ID,
    confirm: env.CONFIRM_DEPLOYMENT,
    bootstrap: {
      target: { id: env.RELEASE_BASE_DEPLOYMENT, sha: env.RELEASE_BASE_SHA },
      backend: JSON.parse(env.RELEASE_BASE_BACKEND),
    },
    git: {
      ...git,
      record: async (data) => {
        writeFileSync(
          'release-manifest.json',
          JSON.stringify(
            { ...data, sha: origin.sha, run: env.GITHUB_RUN_ID },
            null,
            2,
          ),
        )

        process.stdout.write(
          '发布进度 ' + data.phase + ' ' + data.target.id + '\n',
        )

        return git.record(data)
      },
    },
    site,
    database: async (base) => {
      const files = databaseFiles()
      const changes = files.slice(base.count)

      for (const file of changes) {
        const sql = readFileSync('supabase/migrations/' + file.file, 'utf8')

        checkMigration(sql)
      }

      const rehearsal = changes.length ? await rehearse(base) : { rows: [] }

      progress('核对 Supabase 生产项目')
      linkProduction(env)

      return backend(remoteCLI(env), base, rehearsal)
    },
    checkBusiness: () => {
      progress('验收账户登录与业务数据核对')

      return business({ ...env, SUPABASE_PUBLISHABLE_KEY: site.publishableKey })
    },
    checkSite: (url, marker) => verifySite(url, env, marker),
  })

  if (ledgerId)
    appendFileSync(env.GITHUB_OUTPUT, 'ledger_id=' + ledgerId + '\n')
}

if (import.meta.main) {
  try {
    await main(process.env)
  } catch (error) {
    console.error(
      '发布已停止',
      error instanceof SyntaxError ? '接口或配置的 JSON 无效' : error.message,
    )

    process.exitCode = 1
  }
}
