import assert from 'node:assert/strict'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { git } from './git.mjs'

const slugPattern = /^[a-z0-9-]+$/

export function inventory(ref) {
  const config = ref
    ? git('show', ref + ':supabase/config.toml')
    : readFileSync('supabase/config.toml', 'utf8')

  const jwt = Object.fromEntries(
    [
      ...config.matchAll(
        /^\[functions\.([a-z0-9-]+)\]\s*\nverify_jwt\s*=\s*(true|false)\s*$/gm,
      ),
    ].map(([, slug, value]) => [slug, value === 'true']),
  )

  const slugs = ref
    ? git('ls-tree', '-r', '--name-only', ref, '--', 'supabase/functions/')
        .split('\n')
        .map(
          (path) => /^supabase\/functions\/([^/]+)\/index\.ts$/.exec(path)?.[1],
        )
        .filter(Boolean)
    : readdirSync('supabase/functions').filter((slug) =>
        existsSync('supabase/functions/' + slug + '/index.ts'),
      )

  assert(
    slugs.length &&
      slugs.length === Object.keys(jwt).length &&
      slugs.every((slug) => slugPattern.test(slug) && slug in jwt),
    '函数入口与鉴权配置不符',
  )

  return { slugs: slugs.sort(), jwt }
}

function checkEntry(fn, jwt) {
  assert(
    fn?.status === 'ACTIVE' &&
      jwt.includes(fn.verify_jwt) &&
      Number.isSafeInteger(fn.version) &&
      fn.version > 0,
    '函数版本、状态或鉴权不符 ' + (fn?.slug ?? '未知'),
  )
}

export function observedFunctions(list) {
  return list
    .map(
      ({ slug, status, version, verify_jwt, source_sha256, ezbr_sha256 }) => ({
        slug,
        status,
        version,
        verify_jwt,
        ...(source_sha256 ? { source_sha256 } : {}),
        ...(ezbr_sha256 ? { ezbr_sha256 } : {}),
      }),
    )
    .sort((a, b) => a.slug.localeCompare(b.slug))
}

// 迁移前允许已审查的旧、新清单并存，包括上次发布已成功的部分。
// 未知函数和无理由消失的旧接口仍然是漂移，不能由发布自动清理。
export function edgePlan(list, base, target, backendChanged) {
  assert(Array.isArray(list), '函数清单无效')

  const current = new Map(list.map((fn) => [fn.slug, fn]))

  assert(current.size === list.length, '函数清单重复')

  for (const fn of list) {
    assert(
      base.slugs.includes(fn.slug) || target.slugs.includes(fn.slug),
      '未知生产函数，须人工核对 ' + fn.slug,
    )

    checkEntry(
      fn,
      [base.jwt[fn.slug], target.jwt[fn.slug]].filter(
        (value) => typeof value === 'boolean',
      ),
    )
  }

  const added = target.slugs.filter((slug) => !base.slugs.includes(slug))
  const retired = base.slugs.filter((slug) => !target.slugs.includes(slug))

  const authChanges = target.slugs
    .filter(
      (slug) =>
        base.slugs.includes(slug) && base.jwt[slug] !== target.jwt[slug],
    )
    .map((slug) => ({ slug, from: base.jwt[slug], to: target.jwt[slug] }))

  for (const slug of base.slugs)
    assert(
      current.has(slug) || retired.includes(slug),
      '生产缺失已发布函数，须人工核对 ' + slug,
    )

  const changed =
    backendChanged || added.length || retired.length || authChanges.length

  return {
    added,
    retired,
    authChanges,
    observed: observedFunctions(list),
    // 只要发布区间出现后端变更，就覆盖目标清单。不能用首尾差异判断曾经失败的发布。
    deploy: changed ? target.slugs : [],
    remove: retired.filter((slug) => current.has(slug)),
  }
}

export function checkFunctions(list, { slugs, jwt }) {
  assert(Array.isArray(list) && list.length === slugs.length, '函数清单不符')

  assert(
    new Set(list.map((fn) => fn.slug)).size === slugs.length,
    '函数清单重复',
  )

  for (const slug of slugs) {
    const fn = list.find((item) => item.slug === slug)

    checkEntry(fn, [jwt[slug]])
    process.stdout.write(slug + ' v' + fn.version + '\n')
  }
}

export function backendChanged(base) {
  // 检索整个未发布提交区间，而不只比较两个端点。中途变更后撤销也必须收敛。
  return !!git(
    'log',
    '--full-history',
    '--format=%H',
    base + '..HEAD',
    '--',
    'supabase/functions/',
    'supabase/config.toml',
  )
}

// 只检查直接调用旧函数的启用任务，不输出 SQL 命令或凭据。
// 间接调用、旧客户端与在途请求仍由维护审批确认。
export function ensureRetiredJobsStopped(slugs, call) {
  if (!slugs.length) return

  assert(
    slugs.every((slug) => slugPattern.test(slug)),
    '退役函数名称无效',
  )

  const conditions = slugs.map((slug) => "command ilike '%" + slug + "%'")

  const rows = call(
    'db',
    'query',
    '--read-only',
    'select count(*)::integer as active from cron.job where active and (' +
      conditions.join(' or ') +
      ')',
  )

  assert(
    rows.length === 1 && rows[0].active === 0,
    '仍有启用任务调用待退役函数',
  )
}

export function applyEdge(plan, target, call, guard) {
  const read = () => call('functions', 'list').functions

  // 先核对任务，避免删除仍被定时调用的函数。
  ensureRetiredJobsStopped(plan.retired, call)

  if (plan.deploy.length) {
    guard()
    call('functions', 'deploy', ...plan.deploy, '--use-api', '--yes')

    const current = read()

    assert(
      current.every(
        (fn) => target.slugs.includes(fn.slug) || plan.remove.includes(fn.slug),
      ),
      '部署期间出现未知函数，停止退役',
    )

    checkFunctions(
      current.filter((fn) => target.slugs.includes(fn.slug)),
      target,
    )
  }

  for (const slug of plan.remove) {
    if (!read().some((fn) => fn.slug === slug)) continue

    ensureRetiredJobsStopped([slug], call)
    guard()
    call('functions', 'delete', slug, '--yes')
    assert(!read().some((fn) => fn.slug === slug), '退役函数仍存在 ' + slug)
  }

  checkFunctions(read(), target)
}
