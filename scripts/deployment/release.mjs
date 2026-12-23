import { isDeepStrictEqual, parseEnv } from 'node:util'
import { readFileSync, writeFileSync } from 'node:fs'
import {
  checkOrigin,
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

  await guard()

  const last = await git.latest()
  const unfinished = last && last.phase !== 'complete'

  requireState(
    !unfinished || mode !== 'release',
    '有未决的生产发布，须先核对并恢复',
  )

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

      return
    }

    requireState(
      (await site.aliases()).every((id) => id === before.id),
      '正式站已偏离上次记录',
    )

    target = await site.prepare({ sha: origin.sha, run })
  }

  const operation = mode === 'resume' ? 'release' : mode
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
    await git.record({
      phase,
      operation,
      before,
      base,
      target,
      backend: next,
      previous: { target: before, backend: base },
    })

    // 保存检查点需要多次远端请求，期间 main 可能已合入下一次提交。
    if (phase !== 'complete')
      checkOrigin({ ...origin, mode, head: await git.head() })
  }

  const db = await ctx.database(base)

  if (mode === 'rollback') {
    next = await db.verify()
    requireState(isDeepStrictEqual(next, base), '后端已变化，禁止回退')
  } else if (status === 'waiting') {
    const plan = await db.inspect()

    requireState(
      mode === 'resume' ||
        (plan.ledger.length === base.count &&
          isDeepStrictEqual(plan.live, base.functions)),
      '未登记的后端变更',
    )

    if (
      plan.pending.length ||
      plan.functions.length ||
      plan.ledger.length !== base.count ||
      !isDeepStrictEqual(plan.live, base.functions)
    ) {
      requireState(
        ctx.approved === origin.sha,
        '后端变更需核对兼容性并按 SHA 放行',
      )
    }

    await guard()
    requireState((await state()) === 'waiting', '发布期间域名发生变化')
    await record('prepared')
    await db.upgrade(plan, record)
    next = await db.verify()
  } else {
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

    await ctx.checkSite(candidate, target.marker)

    requireState(
      isDeepStrictEqual(await db.verify(), next),
      '验收期间后端发生变化',
    )

    await guard()
    requireState((await state()) === 'waiting', '验收期间生产域名发生变化')
    await record('promoting')

    try {
      await site.promote(target)
    } catch {
      // 请求可能已生效。本次只回读，绝不自动重发提升请求。
      console.warn('提升回执未知，正在核对域名')
    }

    await site.waitForAliases(target)
  }

  requireState((await state()) === 'promoted', '未确认全部域名')
  await ctx.checkSite('https://' + domains[0], target.marker)
  await ctx.checkBusiness()
  requireState(isDeepStrictEqual(await db.verify(), next), '切换后后端核对失败')
  requireState((await state()) === 'promoted', '正式验收后域名不一致')
  await record('complete')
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

  env.SUPABASE_PUBLISHABLE_KEY = parseEnv(
    readFileSync('.env', 'utf8'),
  ).VITE_SUPABASE_PUBLISHABLE_KEY

  const origin = {
    sha: env.GITHUB_SHA,
    ref: env.GITHUB_REF,
    repo: env.GITHUB_REPOSITORY,
    event: env.GITHUB_EVENT_NAME,
    result: env.CI_RESULT,
  }

  const git = github(env)

  await release({
    origin,
    mode: env.RELEASE_MODE,
    run: env.GITHUB_RUN_ID,
    confirm: env.CONFIRM_DEPLOYMENT,
    approved: env.BACKEND_APPROVED_SHA,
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

        await git.record(data)
      },
    },
    site: vercel(env),
    database: async (base) => {
      const files = databaseFiles()
      const changes = files.slice(base.count)

      for (const file of changes) {
        const sql = readFileSync('supabase/migrations/' + file.file, 'utf8')

        requireState(
          !/\b(drop|truncate|revoke|rename)\b|alter\s+column|delete\s+from/i.test(
            sql,
          ),
          '涉及删除、改列或收权，须在独立维护窗口处理',
        )
      }

      const rehearsal = changes.length ? await rehearse(base) : { rows: [] }

      linkProduction(env)

      return backend(remoteCLI(env), base, rehearsal)
    },
    checkBusiness: () => business(env),
    checkSite: (url, marker) => verifySite(url, env, marker),
  })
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
