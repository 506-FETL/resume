import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parse } from 'yaml'

function workflow(name) {
  return parse(readFileSync('.github/workflows/' + name + '.yml', 'utf8'))
}

test('生产发布仅显式传递所需密钥，并隔离到 Production 的发布步骤', () => {
  const caller = workflow('ci').jobs.release
  const release = workflow('release-production')
  const job = release.jobs.production

  const step = job.steps.find(
    ({ run }) => run === 'node scripts/deployment/watch.mjs',
  )

  const names = [
    'VERCEL_TOKEN',
    'VERCEL_AUTOMATION_BYPASS_SECRET',
    'SUPABASE_ACCESS_TOKEN',
    'SMOKE_EMAIL',
    'SMOKE_PASSWORD',
  ]

  assert.equal(caller.uses, './.github/workflows/release-production.yml')
  assert.equal(job.environment, 'Production')
  assert.equal(job.steps[0].with['fetch-depth'], 0)

  const cleanup = job.steps.find(({ run }) => run?.includes('.markFailure()'))

  assert.match(cleanup.if, /failure\(\) \|\| cancelled\(\)/)
  assert.equal(cleanup.env.VERCEL_PROJECT_ID, step.env.VERCEL_PROJECT_ID)

  assert.deepEqual(Object.keys(cleanup.env).sort(), [
    'GH_TOKEN',
    'VERCEL_PROJECT_ID',
  ])

  assert.deepEqual(Object.keys(caller.secrets ?? {}).sort(), names.toSorted())

  for (const name of names) {
    const expression = '${{ secrets.' + name + ' }}'

    assert.equal(caller.secrets[name], expression)
    assert.equal(release.on.workflow_call.secrets[name].required, true)
    assert.equal(step.env[name], expression)
  }
})

test('分支推送不重复跑 CI，同一 PR 取消旧检查，主分支发布不被取消', () => {
  const ci = workflow('ci')

  assert.deepEqual(ci.on.push, { branches: ['main'] })
  assert.ok('pull_request' in ci.on)
  assert.ok('schedule' in ci.on)
  assert.equal(ci.on.workflow_dispatch.inputs.operation.default, 'verify')
  assert.match(ci.concurrency.group, /github.event.pull_request.number/)
  assert.match(ci.concurrency.group, /github.run_id/)

  assert.equal(
    ci.concurrency['cancel-in-progress'],
    "${{ github.event_name == 'pull_request' }}",
  )

  const standalone = workflow('self-host')

  assert.match(standalone.concurrency.group, /github.event.pull_request.number/)
  assert.notEqual(standalone.concurrency.group, ci.concurrency.group)

  assert.equal(
    standalone.concurrency['cancel-in-progress'],
    ci.concurrency['cancel-in-progress'],
  )

  const job = workflow('release-production').jobs.production

  assert.deepEqual(job.concurrency, {
    group: 'gresume-production',
    'cancel-in-progress': false,
  })
})

test('构建、静态检查和 WebKit 独立启动，只有冒烟测试等待构建产物', () => {
  const { build, static: checks, webkit, smoke } = workflow('ci').jobs

  for (const job of [build, checks, webkit]) assert.equal(job.needs, undefined)
  assert.ok(build.steps.some(({ run }) => run === 'pnpm build'))
  assert.ok(checks.steps.some(({ run }) => run === 'pnpm typecheck'))
  assert.ok(checks.steps.some(({ run }) => run === 'pnpm format:check'))
  assert.ok(webkit.steps.some(({ run }) => run?.includes('--browser=webkit')))
  assert.equal(smoke.needs, 'build')
  assert.ok(smoke.steps.some(({ run }) => run === 'pnpm test:smoke'))

  assert.ok(
    smoke.steps.some(
      ({ with: options }) =>
        options?.name === '${{ needs.build.outputs.artifact }}',
    ),
  )
})

test('三个构建入口只按字体输入恢复分片缓存，搜索巡检无需完整构建', () => {
  const fonts = './.github/actions/resume-fonts'
  const action = parse(readFileSync(fonts + '/action.yml', 'utf8'))
  const cache = action.runs.steps[0]

  for (const job of [
    workflow('ci').jobs.build,
    workflow('self-host').jobs['self-host'],
    workflow('release-production').jobs.production,
  ]) {
    const restore = job.steps.findIndex(({ uses }) => uses === fonts)

    const build = job.steps.findIndex(
      ({ run }) =>
        run === 'pnpm build' || run === 'node scripts/deployment/watch.mjs',
    )

    assert.ok(restore >= 0 && restore < build)
  }

  const monitor = workflow('search-monitor').jobs['public-pages']

  assert.ok(!monitor.steps.some(({ run }) => run === 'pnpm build'))
  assert.equal(monitor.steps.at(-1).run, 'pnpm seo:check --from-source')
  assert.match(cache.uses, /^actions\/cache@[a-f0-9]{40}$/)

  assert.equal(cache.with.path, 'node_modules/.cache/resume-fonts')

  assert.match(
    cache.with.key,
    /hashFiles\('scripts\/fonts\/build.mjs', 'pnpm-lock.yaml'\)/,
  )

  assert.equal(cache.with['restore-keys'], undefined)
})

test('单测与两组 Chromium 并行执行，覆盖率必须等到所有报告就绪', () => {
  const jobs = workflow('ci').jobs
  const { vitest, chromium, 'frontend-coverage': coverage } = jobs

  assert.equal(vitest.needs, undefined)
  assert.equal(chromium.needs, undefined)
  assert.deepEqual(chromium.strategy.matrix.shard, [1, 2])
  assert.ok(vitest.steps.some(({ run }) => run === 'pnpm test:coverage'))
  assert.equal(JSON.stringify(jobs).includes('pnpm test:architecture'), false)

  assert.ok(
    chromium.steps.some(
      ({ run }) =>
        run ===
        'pnpm test:e2e --shard=${{ matrix.shard }}/${{ strategy.job-total }}',
    ),
  )

  assert.deepEqual(coverage.needs.toSorted(), ['chromium', 'vitest'])
  assert.equal(coverage.if, undefined)

  assert.match(
    coverage.steps.at(-1).run,
    /report\.mjs.*coverage-vitest.*coverage-chromium-1.*coverage-chromium-2/s,
  )
})

test('发布只依赖受保护的 check，自动入口仅限 main push，手动入口仅供恢复或回退', () => {
  const { check, release } = workflow('ci').jobs

  assert.deepEqual(check.needs.toSorted(), [
    'build',
    'database',
    'edge-functions',
    'frontend-coverage',
    'smoke',
    'static',
    'webkit',
  ])

  assert.equal(check.if, 'always()')

  assert.ok(
    check.steps.at(-1).run.includes(check.needs.map(() => 'success').join(',')),
  )

  assert.equal(release.needs, 'check')
  assert.equal(release.with.result, '${{ needs.check.result }}')

  const job = workflow('release-production').jobs.production

  for (const entry of [release, job]) {
    assert.match(entry.if, /github\.repository == '506-FETL\/resume'/)
    assert.match(entry.if, /github\.ref == 'refs\/heads\/main'/)
    assert.match(entry.if, /github\.ref_protected/)
    assert.match(entry.if, /github\.event_name == 'push'/)
    assert.match(entry.if, /github\.event_name == 'workflow_dispatch'/)
    assert.match(entry.if, /inputs\.operation == 'resume'/)
    assert.match(entry.if, /inputs\.operation == 'rollback'/)
    assert.doesNotMatch(entry.if, /pull_request|schedule|verify/)
  }

  assert.doesNotMatch(JSON.stringify(job), /BACKEND_APPROVED_SHA/)
})

test('GitHub Release 只能接收正式发布回执，写权限与生产凭据相互隔离', () => {
  const ci = workflow('ci')
  const release = workflow('release-production')
  const publish = ci.jobs['github-release']

  assert.deepEqual(ci.permissions, { contents: 'read' })
  assert.equal(ci.jobs.release.permissions.contents, 'read')
  assert.equal(release.permissions.contents, 'read')
  assert.equal(publish.needs, 'release')
  assert.equal(publish.environment, undefined)

  assert.deepEqual(publish.permissions, {
    contents: 'write',
    deployments: 'read',
  })

  assert.match(publish.if, /needs\.release\.result == 'success'/)
  assert.match(publish.if, /needs\.release\.outputs\.ledger_id != ''/)

  assert.doesNotMatch(
    JSON.stringify(publish),
    /secrets\.|rollback|pnpm install/,
  )

  assert.equal(
    release.on.workflow_call.outputs.ledger_id.value,
    '${{ jobs.production.outputs.ledger_id }}',
  )

  assert.equal(
    release.jobs.production.outputs.ledger_id,
    '${{ steps.deploy.outputs.ledger_id }}',
  )

  assert.equal(
    publish.steps.at(-1).env.LEDGER_ID,
    '${{ needs.release.outputs.ledger_id }}',
  )
})
