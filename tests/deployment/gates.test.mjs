import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import {
  checkMigration,
  databaseFiles,
  ledgerDigest,
  hash,
  pendingFiles,
  verifyDryRun,
  edgePlan,
  verifyBusiness,
  validateProject,
  checkCandidate,
  inventory,
  functionTree,
} from '../../scripts/deployment/gates.mjs'
import {
  uploadCandidate,
  verifyProductionConfig,
} from '../../scripts/deployment/platforms.mjs'
import { release } from '../../scripts/deployment/release.mjs'
import {
  backend,
  verifyLink,
  command,
} from '../../scripts/deployment/supabase.mjs'

const sha = 'd'.repeat(40)
const first = { id: 'dpl_1', sha: 'c'.repeat(40) }
const candidate = { id: 'dpl_2', sha, marker: { sha, run: '2' } }
const base = { count: 1, functions: {} }
const previous = { phase: 'complete', target: first, backend: base }

function fixture(withBackend = false) {
  let latest = previous
  let aliases = [first.id, first.id, first.id]
  const events = []

  const db = {
    inspect: () => ({
      pending: [],
      functions: withBackend ? ['resume-share'] : [],
      live: {},
      ledger: [{}],
    }),
    upgrade: async () => {
      events.push('upgrade')
    },
    verify: async () => base,
  }

  const ctx = {
    origin: {
      sha,
      ref: 'refs/heads/main',
      repo: '506-FETL/resume',
      event: 'push',
      result: 'success',
    },
    mode: 'release',
    run: '2',
    git: {
      head: () => sha,
      latest: () => latest,
      record(data) {
        latest = { ...data, sha, ledgerId: data.phase === 'complete' ? 7 : 6 }
        events.push(data.phase)

        return latest.ledgerId
      },
    },
    site: {
      project() {},
      aliases: () => aliases,
      prepare(marker) {
        assert.deepEqual(marker, candidate.marker)
        events.push('build')

        return candidate
      },
      candidate: (target) => 'https://' + target.id + '.vercel.app',
      promote(target) {
        events.push('promote')
        aliases = aliases.map(() => target.id)
      },
      waitForAliases() {},
    },
    database: () => db,
    checkBusiness() {
      events.push('business')
    },
    checkSite(url) {
      events.push(url.includes('vercel.app') ? 'preview' : 'live')
    },
  }

  function recover(mode = 'resume', target = candidate) {
    ctx.mode = mode
    ctx.origin.event = 'workflow_dispatch'
    ctx.confirm = target.id
  }

  return {
    ctx,
    events,
    db,
    recover,
    setAliases: (value) => {
      aliases = value
    },
    last: () => latest,
  }
}

for (const result of [
  'failure',
  'cancelled',
  'skipped',
  'timed_out',
  'pending',
  undefined,
]) {
  test('CI ' + result + ' 不得开始生产构建', async () => {
    const { ctx, events } = fixture()

    ctx.origin.result = result
    await assert.rejects(release(ctx), /CI/)
    assert.deepEqual(events, [])
  })
}

for (const change of [
  { ref: 'refs/heads/dev' },
  { event: 'pull_request' },
  { event: 'schedule' },
  { repo: 'some/fork' },
  { sha: '1'.repeat(40) },
]) {
  test('拒绝非目标运行 ' + JSON.stringify(change), async () => {
    const { ctx, events } = fixture()

    Object.assign(ctx.origin, change)
    await assert.rejects(release(ctx))
    assert.deepEqual(events, [])
  })
}

test('通过完整验收后仅提升一次，重复执行保持原版本', async () => {
  const { ctx, events, last } = fixture()

  assert.equal(await release(ctx), 7)

  assert.deepEqual(events, [
    'build',
    'business',
    'live',
    'preview',
    'promoting',
    'promote',
    'live',
    'business',
    'complete',
  ])

  assert.equal(await release(ctx), 7)
  assert.equal(events.filter((x) => x === 'promote').length, 1)
  assert.equal(last().target.id, candidate.id)
})

test('迁移或函数失败，停止并冻结下一次发布', async () => {
  const { ctx, events, db, last } = fixture(true)

  db.upgrade = async (_, record) => {
    await record('edge-resume-share')

    throw Error('函数失败')
  }

  await assert.rejects(release(ctx), /函数失败/)
  assert.equal(last().phase, 'edge-resume-share')
  await assert.rejects(release(ctx), /未决/)
  assert.ok(!events.includes('promote'))
})

test('合并后的兼容变更按实际计划执行，无需单独批准提交', async () => {
  const { ctx, events, db } = fixture()
  const plan = db.inspect()

  db.inspect = () => ({ ...plan, pending: ['example.sql'] })
  db.verify = () => ({ ...base, count: 2 })
  await release(ctx)
  assert.ok(events.indexOf('upgrade') > events.indexOf('prepared'))
  assert.ok(events.includes('complete'))
})

test('旧提交即使完成验收也不能覆盖更新的 main', async () => {
  const { ctx, events } = fixture()

  ctx.checkSite = () => {
    ctx.git.head = () => 'f'.repeat(40)
  }

  await assert.rejects(release(ctx), /CI/)
  assert.ok(!events.includes('promote'))
})

test('保存检查点时 main 前移，不能再更新后端或切换生产域名', async () => {
  for (const phase of ['prepared', 'promoting']) {
    const { ctx, events, last } = fixture(true)
    const save = ctx.git.record

    ctx.git.record = (record) => {
      save(record)

      if (record.phase === phase) ctx.git.head = () => 'e'.repeat(40)
    }

    await assert.rejects(release(ctx), /CI/)
    assert.equal(last().phase, phase)

    if (phase === 'prepared') assert.ok(!events.includes('upgrade'))

    assert.ok(!events.includes('promote'))
  }
})

test('提升回执丢失，通过全部域名复核，不能重复提升', async () => {
  const { ctx, events, last } = fixture()
  const promote = ctx.site.promote

  ctx.site.promote = (t) => {
    promote(t)

    throw Error('超时')
  }

  await release(ctx)
  assert.equal(last().phase, 'complete')
  assert.equal(events.filter((x) => x === 'promote').length, 1)
})

test('提升后中断，恢复只补验收，不重做升级', async () => {
  const { ctx, events, last, recover } = fixture(true)

  ctx.site.waitForAliases = () => {
    throw Error('中断')
  }

  await assert.rejects(release(ctx), /中断/)
  assert.equal(last().phase, 'promoting')
  recover()
  await release(ctx)
  assert.equal(last().phase, 'complete')

  for (const e of ['build', 'upgrade', 'promote'])
    assert.equal(events.filter((x) => x === e).length, 1)
})

test('混用域名时拒绝推进', async () => {
  const { ctx, events, setAliases } = fixture()

  ctx.checkBusiness = () => setAliases(['dpl_1', 'dpl_2', 'dpl_1'])
  await assert.rejects(release(ctx), /域名/)
  assert.ok(!events.includes('promote'))
})

test('恢复前端需指定已验收的前版，禁止回写数据库', async () => {
  const { ctx, recover, events, last } = fixture(true)

  await release(ctx)
  recover('rollback')
  await assert.rejects(release(ctx), /部署 ID/)
  recover('rollback', first)
  assert.equal(await release(ctx), undefined)
  assert.equal(last().target.id, first.id)
  assert.equal(events.filter((x) => x === 'upgrade').length, 1)
})

test('已变更数据库时不自动回退', async () => {
  const { ctx, recover, db } = fixture()

  db.verify = () => ({ ...base, count: 2 })
  await release(ctx)
  recover('rollback', first)
  await assert.rejects(release(ctx), /后端已变化/)
})

const files = databaseFiles()
const rows = files.map((file) => ({ ...file, digest: hash(file.name) }))

const snapshot = {
  count: files.length,
  files: ledgerDigest(files),
  ledger: ledgerDigest(rows),
}

test('远端多出、短缺、语句变动、文件改写均阻止发布', () => {
  assert.deepEqual(pendingFiles(files, rows, snapshot), [])

  for (const db of [
    [...rows, rows[0]],
    rows.slice(0, -1),
    [{ ...rows[0], digest: hash('rewrite') }, ...rows.slice(1)],
  ]) {
    assert.throws(() => pendingFiles(files, db, snapshot))
  }

  assert.throws(() =>
    pendingFiles(
      [{ ...files[0], digest: hash('changed') }, ...files.slice(1)],
      rows,
      snapshot,
    ),
  )
})

test('重试从已确认的新迁移后开始，预演必须逐项匹配', () => {
  const partial = rows.slice(0, -1)

  const original = {
    count: files.length - 2,
    files: ledgerDigest(files.slice(0, -2)),
    ledger: ledgerDigest(rows.slice(0, -2)),
  }

  const pending = pendingFiles(files, partial, original, rows)

  assert.deepEqual(pending, [files.at(-1).file])

  const plan = { migrations: pending, dryRun: true, seeds: [], roles: [] }

  verifyDryRun(plan, pending)
  assert.throws(() => verifyDryRun({ ...plan, migrations: [] }, pending))
  assert.throws(() => pendingFiles(files, partial, original, []))
})

test('共享文件触发实际依赖方，类型和无关函数不误发', () => {
  const read = (path) => readFileSync(path, 'utf8')
  const original = inventory(read)

  const changed = inventory(
    (p) =>
      read(p) +
      (p.endsWith('/shared/resume-import-contract.ts') ? '\n// change' : ''),
  )

  const affected = Object.keys(original).filter(
    (k) => original[k].tree !== changed[k].tree,
  )

  assert.ok(affected.includes('resume-import'))
  assert.ok(!affected.includes('github-stars-refresh'))

  const paths = []

  functionTree('example', (p) => {
    paths.push(p)

    return "import type { Test } from './only-type.ts'"
  })

  assert.deepEqual(paths, ['supabase/functions/example/index.ts'])
})

test('部分函数已生效时只补未完成项，未知版本或鉴权漂移即停', () => {
  const old = {
    tree: 'A',
    jwt: false,
    status: 'ACTIVE',
    version: 1,
    bundle: hash('A'),
  }

  const current = { ...old, tree: 'B', version: 2, bundle: hash('B') }

  const before = { a: old, b: old },
    after = { a: current, b: current }

  assert.deepEqual(edgePlan(before, after, { a: current, b: old }), ['b'])

  for (const change of [
    { status: 'FAILED' },
    { tree: 'X' },
    { jwt: true },
    { version: 1 },
  ]) {
    assert.throws(() =>
      edgePlan(before, after, { a: { ...current, ...change }, b: old }),
    )
  }
})

test('真实后端调度在数据库未完成时禁止部署函数', async () => {
  const commands = []

  const api = (args) => {
    commands.push(args[0] + ' ' + args[1])

    if (args[1] === 'query') return { rows }
    if (args.includes('--dry-run'))
      return { migrations: [], roles: [], seeds: [], dryRun: true }

    throw Error('意外调用')
  }

  await assert.rejects(
    backend(api, snapshot, { rows }).upgrade(
      { pending: ['missing.sql'], functions: ['resume-share'] },
      async () => {},
    ),
    /预演/,
  )

  assert.deepEqual(commands, ['db query', 'db push'])
})

test('候选部署压缩上传预构建产物，保留提交标记且不切换正式域名', () => {
  const calls = []

  const cli = (args) => {
    calls.push(args)
    assert.equal(args[0], 'deploy')
    assert.ok(args.includes('--prebuilt'))
    assert.ok(args.includes('--archive=tgz'))
    assert.ok(args.includes('--prod'))
    assert.ok(args.includes('--skip-domain'))
    assert.equal(args[args.indexOf('--meta') + 1], 'releaseSha=' + sha)

    if (args.includes('--dry'))
      return JSON.stringify({
        fileCount: 1,
        totalSize: 65230133,
        files: [{ size: 65230133 }],
      })

    return 'https://candidate.vercel.app'
  }

  assert.equal(uploadCandidate(cli, sha), 'candidate.vercel.app')

  assert.deepEqual(calls, [[...calls[1], '--dry', '--json'], calls[1]])

  assert.throws(
    () =>
      uploadCandidate(
        (args) =>
          args.includes('--dry')
            ? cli(args)
            : 'https://candidate.vercel.app.invalid',
        sha,
      ),
    /候选地址无效/,
  )
})

test('项目错误、自动别名开启或部署 SHA 错配均拒绝', () => {
  const config = {
    id: 'p',
    accountId: 'org',
    nodeVersion: '24.x',
    autoAssignCustomDomains: false,
    ssoProtection: { deploymentType: 'all_except_custom_domains' },
  }

  validateProject(config, 'org', 'p')

  assert.throws(() =>
    validateProject({ ...config, autoAssignCustomDomains: true }, 'org', 'p'),
  )

  assert.throws(() => validateProject(config, 'org', 'another'))

  assert.throws(() =>
    checkCandidate(
      {
        projectId: 'p',
        target: 'production',
        readyState: 'READY',
        id: 'dpl_a',
        url: 'test.vercel.app',
        meta: { releaseSha: 'old' },
      },
      'p',
      sha,
    ),
  )
})

test('HTTP 200 缺字段、空样本与业务验证失败不能放行', async () => {
  const good = {
    cards: [{ settings_revision: 1 }],
    history: { items: [{ version_no: 1 }] },
    receipts: [],
    conversations: [{ metadata_revision: 1 }],
    messages: [{ revision: 1 }],
  }

  verifyBusiness(good)

  for (const key of Object.keys(good))
    assert.throws(() => verifyBusiness({ ...good, [key]: [{}] }))

  const { ctx, events } = fixture()

  ctx.checkBusiness = () => verifyBusiness({ ...good, cards: [] })
  await assert.rejects(release(ctx))
  assert.ok(!events.includes('promote'))
})

test('未决发布遇到新 main 时仍须确认旧 ID，并重新构建新提交', async () => {
  const { ctx, events, db, recover, last } = fixture(true)

  db.upgrade = () => {
    throw Error('中断')
  }

  await assert.rejects(release(ctx), /中断/)

  const newer = 'e'.repeat(40)

  ctx.origin.sha = newer
  ctx.git.head = () => newer
  recover()
  ctx.site.prepare = (marker) => ({ sha: newer, id: 'dpl_new', marker })
  db.upgrade = () => {}

  await release(ctx)
  assert.equal(last().target.sha, newer)
  assert.equal(events.filter((e) => e === 'promote').length, 1)
})

test('回退后丢失回执不得切回故障版本，也不要求故障版本健康', async () => {
  const { ctx, recover, last, events } = fixture()

  await release(ctx)
  recover('rollback', first)
  ctx.checkSite = (_, marker) => assert.equal(marker, undefined)
  ctx.site.waitForAliases = () => {
    throw Error('中断')
  }

  await assert.rejects(release(ctx), /中断/)
  await release(ctx)
  assert.equal(last().target.id, first.id)
  assert.equal(events.filter((e) => e === 'promote').length, 2)
})

test('专用账号验证实际 RPC 参数和 Edge 列表，接口异常也释放测试会话', async (t) => {
  const { business } = await import('../../scripts/deployment/verify.mjs')

  const env = {
    SUPABASE_PROJECT_REF: 'fixture',
    SUPABASE_PUBLISHABLE_KEY: 'test',
    SMOKE_EMAIL: 'smoke@example.invalid',
    SMOKE_PASSWORD: 'fixture',
  }

  const resume_id = '11111111-1111-4111-8111-111111111111'

  let logout = 0,
    badArchive = false

  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const name = new URL(url).pathname.split('/').at(-1)

    if (name === 'token')
      return Response.json({
        user: { email: env.SMOKE_EMAIL },
        access_token: 'fixture',
      })
    if (name === 'logout') {
      logout++

      return new Response(null, { status: 204 })
    }

    assert.equal(init.headers.authorization, 'Bearer fixture')

    if (name === 'get_share_management_cards')
      assert.equal(JSON.parse(init.body).p_page, 1)
    if (name === 'list_history_version_page')
      assert.equal(JSON.parse(init.body).p_page, 0)
    if (name === 'experience-sources') {
      assert.equal(JSON.parse(init.body.get('input')).action, 'list')

      return Response.json(
        badArchive ? {} : { items: [], total: 0, hasMore: false },
      )
    }

    return Response.json(
      {
        resume_config: [{ resume_id }],
        ai_conversations: [{ id: resume_id, metadata_revision: 1 }],
        get_share_management_cards: [{ resume_id, settings_revision: 0 }],
        list_history_version_page: { items: [{ version_no: 1 }] },
        pending_resume_restores: [],
        ai_messages: [{ revision: 0 }],
        company: [{ board_rank: '1' }],
        ats: [{ resume_id }],
      }[name],
    )
  })

  await business(env)
  badArchive = true
  await assert.rejects(business(env), /职业档案/)
  assert.equal(logout, 2)
})

test('回退完成后不能重跑原任务重新发布故障提交', async () => {
  const { ctx, recover } = fixture()

  await release(ctx)
  recover('rollback', first)
  await release(ctx)
  ctx.mode = 'release'
  ctx.origin.event = 'push'
  await assert.rejects(release(ctx), /已回退/)
})

test('构建失败不得开始后端更新，候选失败不得提升', async () => {
  for (const stage of ['build', 'preview']) {
    const { ctx, events } = fixture()

    const stop = () => {
      throw Error('候选失败')
    }

    if (stage === 'build') ctx.site.prepare = stop
    else
      ctx.checkSite = (url) => {
        if (url.includes('vercel.app')) stop()
      }

    await assert.rejects(release(ctx), /候选失败/)

    if (stage === 'build') assert.ok(!events.includes('upgrade'))

    assert.ok(!events.includes('promote'))
  }
})

test('验收等待期间后端再次变化时停止切换', async () => {
  const { ctx, db, events } = fixture()

  ctx.checkSite = () => {
    db.verify = () => ({ ...base, count: 2 })
  }

  await assert.rejects(release(ctx), /后端发生变化/)
  assert.ok(!events.includes('promote'))
})

test('全新 runner 首次关联后须独立读回生产项目和默认分支', () => {
  const project_ref = 'a'.repeat(20)
  const target = { project_ref, environment: 'production' }

  const branch = {
    project_ref,
    parent_project_ref: project_ref,
    is_default: true,
  }

  const project = { target, branches: [branch] }

  const linked = {
    project_ref,
    target: { ...target, environment: 'unverified' },
  }

  verifyLink(linked, project_ref, project)
  verifyLink({ project_ref, target }, project_ref, project)

  for (const response of [
    undefined,
    { ...project, target: linked.target },
    { ...project, target: { ...target, environment: 'preview' } },
    { ...project, target: { ...target, project_ref: 'b'.repeat(20) } },
    { target, branches: [] },
    { target, branches: [branch, branch] },
    { target, branches: [{ ...branch, is_default: false }] },
    { target, branches: [{ ...branch, parent_project_ref: 'b'.repeat(20) }] },
  ])
    assert.throws(() => verifyLink(linked, project_ref, response))

  assert.throws(() => verifyLink(linked, 'b'.repeat(20), project))

  assert.throws(() =>
    verifyLink(
      { ...linked, target: { ...target, environment: 'preview' } },
      project_ref,
      project,
    ),
  )
})

test('发布、恢复与回退只接受 Production 提供的目标项目和有效公开密钥', async () => {
  const ref = 'a'.repeat(20)
  const url = 'https://' + ref + '.supabase.co'
  const key = 'sb_publishable_test'
  const config = { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key }
  const calls = []
  const get = async (...args) => calls.push(args)

  for (const invalid of [
    {},
    { VITE_SUPABASE_URL: url },
    { ...config, VITE_SUPABASE_URL: 'https://other.invalid' },
    { ...config, VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_test' },
  ])
    await assert.rejects(
      verifyProductionConfig(invalid, ref, get),
      /Production/,
    )

  assert.deepEqual(calls, [])

  await assert.rejects(
    verifyProductionConfig(config, ref, async () => {
      throw new Error('HTTP 401')
    }),
    /401/,
  )

  assert.deepEqual(await verifyProductionConfig(config, ref, get), { url, key })

  assert.deepEqual(calls, [
    [url + '/auth/v1/settings', { headers: { apikey: key } }],
  ])
})

test('预演结果缺失或压缩后仍超限，不尝试真正上传', () => {
  for (const report of [
    {},
    { fileCount: 1, totalSize: 0, files: [] },
    { fileCount: 1, totalSize: 128000000, files: [{ size: 128000000 }] },
  ]) {
    let attempts = 0

    assert.throws(
      () =>
        uploadCandidate((args) => {
          attempts++
          assert.ok(args.includes('--dry'))

          return JSON.stringify(report)
        }, sha),
      /预演|上限/,
    )

    assert.equal(attempts, 1)
  }
})

test('密钥和原始错误不进入发布日志，仅提示已识别的错误类型', () => {
  assert.throws(
    () =>
      command(process.execPath, [
        '-e',
        "console.error('size_limit_exceeded private-sample');process.exit(1)",
      ]),
    (error) =>
      /上传.*上限/.test(error.message) &&
      !error.message.includes('private-sample'),
  )
})

test('不允许按普通函数更新改变鉴权开关', () => {
  const fn = {
    tree: 'a',
    jwt: true,
    status: 'ACTIVE',
    version: 1,
    bundle: hash('a'),
  }

  assert.throws(
    () => edgePlan({ a: fn }, { a: { ...fn, jwt: false } }, { a: fn }),
    /鉴权/,
  )
})

test('未登记的生产漂移不能被自动放行', async () => {
  for (const drift of [{ ledger: [{}, {}] }, { live: { extra: {} } }]) {
    const { ctx, db, events } = fixture()
    const plan = db.inspect()

    db.inspect = () => ({ ...plan, ...drift })
    await assert.rejects(release(ctx), /未登记/)
    assert.ok(!events.includes('prepared'))
    assert.ok(!events.includes('upgrade'))
  }
})

test('正式验收失败只恢复已验证的上一版，原运行报错且不能再回退到故障版', async () => {
  const { ctx, last, events, recover } = fixture()
  const check = ctx.checkSite

  ctx.checkSite = (url, marker) => {
    if (url.includes('506resume.cc') && marker?.sha === sha)
      throw Error('正式站异常')

    check(url)
  }

  await assert.rejects(release(ctx), /已自动回退/)
  assert.equal(last().operation, 'rollback')
  assert.equal(last().phase, 'complete')
  assert.equal(last().target.id, first.id)
  assert.equal(events.filter((x) => x === 'promote').length, 2)
  assert.ok(!events.includes('upgrade'))
  await assert.rejects(release(ctx), /已回退/)
  recover('rollback', candidate)
  await assert.rejects(release(ctx), /无已验证前版/)
})

test('后端变动、域名混用、旧版不健康或 main 前移时禁止自动回退', async () => {
  for (const reason of ['changed', 'drift', 'mixed', 'unhealthy', 'outdated']) {
    const { ctx, last, events, db, setAliases } = fixture()

    if (reason === 'changed') db.verify = () => ({ ...base, count: 2 })

    ctx.checkSite = (url, marker) => {
      if (url.includes('506resume.cc') && marker?.sha === sha) {
        if (reason === 'drift') db.verify = () => ({ ...base, count: 2 })
        if (reason === 'mixed')
          setAliases([first.id, candidate.id, candidate.id])
        if (reason === 'outdated') ctx.git.head = () => '1'.repeat(40)

        throw Error('正式站异常')
      }
      if (reason === 'unhealthy' && url.includes('vercel.app') && !marker)
        throw Error('旧版不可用')
    }

    await assert.rejects(release(ctx))
    assert.equal(events.filter((x) => x === 'promote').length, 1)
    assert.equal(last().phase, 'promoting')
    assert.equal(last().operation, 'release')
  }
})

test('自动回退时回执中断，按原 ID 恢复只补验收', async () => {
  const { ctx, events, recover, last } = fixture()

  ctx.checkSite = (url, marker) => {
    if (url.includes('506resume.cc') && marker?.sha === sha)
      throw Error('正式站异常')
  }
  ctx.site.waitForAliases = (target) => {
    if (target.id === first.id) throw Error('回退回执丢失')
  }

  await assert.rejects(release(ctx), /回退回执丢失/)
  assert.equal(last().operation, 'rollback')
  assert.equal(last().phase, 'promoting')
  recover('rollback', first)
  await release(ctx)
  assert.equal(last().phase, 'complete')
  assert.equal(events.filter((x) => x === 'promote').length, 2)
})

test('新迁移允许增量写入，拦截数据清空、改列、收权和鉴权放宽', async () => {
  for (const sql of [
    'drop table public.resume_config',
    'truncate public.company',
    'delete /* note */ from public.ats',
    'update public.ats set name = null',
    'alter table public.company alter column name type int',
    'alter table public.company rename column name to title',
    'alter table public.company disable row level security',
    'revoke execute on function public.test() from anon',
    'grant all privileges on public.resume_config to anon',
  ])
    assert.throws(() => checkMigration(sql), /维护窗口/)
  checkMigration('alter table public.company add column note text')

  checkMigration(
    "insert into storage.buckets values ('example') on conflict do nothing",
  )
})

test('无后端写入时，候选验收失败不应冻结下一次正常发布', async () => {
  const { ctx, events, last } = fixture()
  const original = ctx.checkSite

  ctx.checkSite = (url) => {
    if (url.includes('vercel.app')) throw Error('候选页异常')
  }

  await assert.rejects(release(ctx), /候选页异常/)
  assert.equal(last().phase, 'complete')
  assert.ok(!events.includes('upgrade'))
  ctx.checkSite = original
  await release(ctx)
  assert.equal(last().target.id, candidate.id)
})

test('新 main 只接管切换前已全部生效的同版后端，重新构建验收并保留版本来源', async () => {
  const { ctx, events, db, last } = fixture(true)

  db.upgrade = async (_, record) => {
    await record('edge-resume-share')

    throw Error('意外中断')
  }

  await assert.rejects(release(ctx), /意外中断/)

  const newer = 'e'.repeat(40)

  ctx.origin.sha = newer
  ctx.git.head = () => newer
  ctx.git.checkBackendSource = (from, to) =>
    assert.deepEqual([from, to], [sha, newer])
  ctx.site.prepare = (marker) => ({ sha: newer, id: 'dpl_new', marker })
  db.upgrade = () => assert.fail('不得重复部署')
  db.inspect = () => ({
    pending: [],
    functions: [],
    live: {},
    ledger: [{}, {}],
  })
  db.verify = () => ({ ...base, count: 2 })

  await release(ctx)
  assert.equal(last().target.sha, newer)
  assert.equal(last().notesSha, sha)
  assert.equal(last().phase, 'complete')
  assert.equal(events.filter((x) => x === 'promote').length, 1)
})

test('后端仍有待办、来源变更、提升回执未知或域名漂移时，新 main 不自动写入', async () => {
  for (const reason of ['pending', 'changed', 'promoting', 'aliases']) {
    const { ctx, events, db, setAliases } = fixture(true)
    const newer = 'e'.repeat(40)

    ctx.git.latest = () => ({
      phase: reason === 'promoting' ? 'promoting' : 'database',
      sha,
      operation: 'release',
      before: first,
      target: candidate,
      base,
    })
    ctx.git.head = () => newer
    ctx.origin.sha = newer
    ctx.site.prepare = (marker) => ({ sha: newer, id: 'dpl_new', marker })
    ctx.git.checkBackendSource = () => {
      if (reason === 'changed') throw Error('变更')
    }

    if (reason === 'aliases') setAliases([first.id, first.id, candidate.id])
    if (reason !== 'pending')
      db.inspect = () => ({
        pending: [],
        functions: [],
        live: {},
        ledger: [{}],
      })

    await assert.rejects(release(ctx))
    assert.ok(!events.includes('promote') && !events.includes('upgrade'))
  }
})
