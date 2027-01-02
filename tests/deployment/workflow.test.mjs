import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parse } from 'yaml'

function workflow(name) {
  return parse(readFileSync('.github/workflows/' + name + '.yml', 'utf8'))
}

test('本机、自托管、CI 与发布流程共用 Supabase CLI 固定版本', () => {
  const { devDependencies } = JSON.parse(readFileSync('package.json', 'utf8'))

  assert.match(devDependencies.supabase, /^\d+\.\d+\.\d+$/)

  for (const name of ['ci', 'self-host', 'release-production'])
    assert.doesNotMatch(JSON.stringify(workflow(name)), /supabase@\d/)

  const publish = workflow('release-production').jobs['publish-production']
  const install = publish.steps.find(({ run }) => run?.includes('supabase@'))

  assert.match(
    install.run,
    /require\('\.\/package\.json'\)\.devDependencies\.supabase/,
  )

  assert.match(install.run, /supabase@\$cli/)
})

test('候选、生产写入、巡检和版本发布依序执行，只有写入持锁', () => {
  const ci = workflow('ci')
  const release = workflow('release-production')
  const jobs = release.jobs
  const prepare = jobs['prepare-candidate']
  const publish = jobs['publish-production']
  const smoke = jobs['post-deploy-smoke']
  const notes = ci.jobs['github-release']

  assert.deepEqual(Object.keys(jobs), [
    'prepare-candidate',
    'publish-production',
    'post-deploy-smoke',
  ])

  assert.equal(publish.needs, 'prepare-candidate')
  assert.equal(smoke.needs, 'publish-production')
  assert.equal(prepare.concurrency, undefined)
  assert.equal(smoke.concurrency, undefined)
  assert.equal(smoke.environment, undefined)
  assert.equal(prepare.environment, 'Production')
  assert.equal(publish.environment, 'Production')

  assert.deepEqual(
    [prepare, publish, smoke, notes].map((job) => job['timeout-minutes']),
    [10, 8, 8, 3],
  )

  assert.equal(
    smoke.steps.find((step) => step.id === 'smoke')['timeout-minutes'],
    2,
  )

  for (const job of [prepare, smoke]) {
    const pnpm = job.steps.findIndex((step) =>
      step.uses?.startsWith('pnpm/action-setup@'),
    )

    const node = job.steps.findIndex((step) =>
      step.uses?.startsWith('actions/setup-node@'),
    )

    assert.ok(pnpm >= 0 && pnpm < node)
    assert.equal(job.steps[node].with.cache, 'pnpm')
  }

  assert.doesNotMatch(JSON.stringify(publish), /pnpm/)

  assert.doesNotMatch(
    JSON.stringify([prepare, publish]),
    /playwright|chromium|watch\.mjs|ledger|CONFIRM_DEPLOYMENT/,
  )

  assert.doesNotMatch(
    JSON.stringify(prepare),
    /SUPABASE_ACCESS_TOKEN|SMOKE_PASSWORD/,
  )

  assert.doesNotMatch(JSON.stringify([smoke, notes]), /secrets\./)
  assert.match(JSON.stringify(smoke), /smoke\.mjs/)

  for (const name of [
    'VERCEL_TOKEN',
    'VERCEL_AUTOMATION_BYPASS_SECRET',
    'SUPABASE_ACCESS_TOKEN',
    'SMOKE_EMAIL',
    'SMOKE_PASSWORD',
  ]) {
    const ref = '${{ secrets.' + name + ' }}'

    assert.equal(ci.jobs.release.secrets[name], ref)
    assert.equal(release.on.workflow_call.secrets[name].required, true)

    assert.ok(
      [...prepare.steps, ...publish.steps].some(
        (step) => step.env?.[name] === ref,
      ),
    )
  }

  const build = prepare.steps.map((step) => step.run).join(' ')

  assert.match(
    build,
    /vercel build --prod.*--prebuilt --archive=tgz --prod --skip-domain.*--dry.*verify-http/ms,
  )

  const steps = publish.steps.map((step) => step.run).join(' ')

  assert.match(
    steps,
    /preflight.*database.*edge.*supabase\.mjs verify.*--backend.*before-promote.*vercel promote.*confirmed/s,
  )

  assert.doesNotMatch(steps, /--force|--prune|rollback/)

  assert.ok(
    publish.steps.some(
      (step) =>
        step.if === 'always()' &&
        step.with?.path?.includes('backend-release-plan.json') &&
        step.with?.path?.includes('backend-release-result.json'),
    ),
  )
})

test('数据库作业检出完整历史，CI 只传入 Git 基线', () => {
  const db = workflow('ci').jobs.database

  assert.equal(db.steps[0].with['fetch-depth'], 0)
  assert.equal(db.environment, undefined)

  assert.doesNotMatch(
    JSON.stringify(db),
    /secrets\.|SUPABASE_ACCESS_TOKEN|--remote/,
  )

  assert.match(
    db.steps.at(-1).env.MIGRATION_BASE,
    /pull_request.base.sha.*github.event.before/,
  )
})

test('分支推送不重复跑 CI，同一 PR 取消旧检查，主分支发布不被取消', () => {
  const ci = workflow('ci')

  assert.deepEqual(ci.on.push, { branches: ['main'] })
  assert.ok('pull_request' in ci.on)
  assert.ok('schedule' in ci.on)
  assert.ok('workflow_dispatch' in ci.on)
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

  const job = workflow('release-production').jobs['publish-production']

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
    workflow('release-production').jobs['prepare-candidate'],
  ]) {
    const restore = job.steps.findIndex(({ uses }) => uses === fonts)

    const build = job.steps.findIndex(
      ({ run }) => run === 'pnpm build' || run?.includes('vercel build --prod'),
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

test('Office 预览独立安装服务器工作区并在 PR 检查实际函数包', () => {
  const job = workflow('ci').jobs['office-preview']

  assert.equal(job.if, undefined)
  assert.doesNotMatch(JSON.stringify(job), /secrets\./)

  assert.ok(
    job.steps.some(({ run }) => run === 'pnpm install --frozen-lockfile'),
  )

  assert.equal(
    job.steps.at(-1).run,
    'node --test tests/office/preview.test.mjs',
  )
})

test('发布只依赖受保护的 check，自动入口仅限 main push，手动入口只验证', () => {
  const { check, release } = workflow('ci').jobs

  assert.deepEqual(check.needs.toSorted(), [
    'build',
    'database',
    'edge-functions',
    'frontend-coverage',
    'office-preview',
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

  const job = workflow('release-production').jobs['prepare-candidate']

  for (const entry of [release, job]) {
    assert.match(entry.if, /github\.repository == '506-FETL\/resume'/)
    assert.match(entry.if, /github\.ref == 'refs\/heads\/main'/)
    assert.match(entry.if, /github\.ref_protected/)
    assert.match(entry.if, /github\.event_name == 'push'/)

    assert.doesNotMatch(
      entry.if,
      /pull_request|schedule|workflow_dispatch|inputs\.operation/,
    )
  }
})

test('GitHub Release 只能接收正式巡检成功的当前提交，不能读写生产凭据', () => {
  const ci = workflow('ci')
  const release = workflow('release-production')
  const job = ci.jobs['github-release']

  assert.deepEqual(ci.permissions, { contents: 'read' })
  assert.deepEqual(ci.jobs.release.permissions, { contents: 'read' })
  assert.deepEqual(release.permissions, { contents: 'read' })
  assert.equal(job.needs, 'release')
  assert.equal(job.environment, undefined)
  assert.deepEqual(job.permissions, { contents: 'write' })
  assert.match(job.if, /needs\.release\.result == 'success'/)
  assert.match(job.if, /needs\.release\.outputs\.verified_sha == github\.sha/)

  assert.equal(
    release.on.workflow_call.outputs.verified_sha.value,
    '${{ jobs.post-deploy-smoke.outputs.verified_sha }}',
  )

  assert.doesNotMatch(
    JSON.stringify(job),
    /secrets\.|ledger|rollback|pnpm install|BASE_SHA|PUSH_BASE/,
  )
})
