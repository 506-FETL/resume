import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { git, checkMain } from '../../scripts/deployment/git.mjs'
import {
  businessProjections,
  verifyBusiness,
  verifyResume,
  verifySite,
} from '../../scripts/deployment/verify-http.mjs'
import {
  checkMigration,
  inspectPending,
  checkPending,
} from '../../scripts/deployment/migration-policy.mjs'
import {
  migrationFiles,
  upgradeBase,
} from '../../scripts/deployment/migrations.mjs'
import {
  validateProject,
  checkCandidate,
  verifyProductionConfig,
  agreedDeployment,
  manifest,
} from '../../scripts/deployment/vercel.mjs'
import {
  verifyLink,
  verifyDryRun,
  database,
  pendingFiles,
} from '../../scripts/deployment/supabase.mjs'

const sha = 'd'.repeat(40)
const resumeId = '22222222-2222-4222-8222-222222222222'

const sampleCard = {
  resume_id: resumeId,
  settings_revision: 0,
  is_active: false,
}

const sampleConversation = {
  id: '11111111-1111-4111-8111-111111111111',
  title: '验收会话',
  resume_id: null,
  created_at: '2026-12-31T00:00:00Z',
  updated_at: '2026-12-31T00:00:00Z',
}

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

test('分享卡片为空、简历不匹配、修订号异常和未停用分别报错', () => {
  const check = (cards) =>
    verifyResume(resumeId, cards, { items: [{ version_no: 1 }] })

  check([sampleCard])
  assert.throws(() => check(null), /分享列表返回值异常/)
  assert.throws(() => check([]), /未读到测试分享/)

  assert.throws(
    () => check([{ ...sampleCard, resume_id: sampleConversation.id }]),
    /分享与验收简历不匹配/,
  )

  for (const settings_revision of [undefined, '0', -1, 0.5])
    assert.throws(
      () => check([{ ...sampleCard, settings_revision }]),
      /设置修订号/,
    )

  for (const is_active of [true, undefined])
    assert.throws(() => check([{ ...sampleCard, is_active }]), /停用/)
})

test('HTTP 200 缺字段、空样本与业务验证失败不能放行', () => {
  const good = {
    resumeId,
    cards: [sampleCard],
    history: { items: [{ version_no: 1 }] },
    conversations: [sampleConversation],
    messages: [{ revision: 1 }],
  }

  verifyBusiness(good)

  assert.throws(() =>
    verifyBusiness({ ...good, history: { ...good.history, pending: [] } }),
  )

  for (const key of ['cards', 'history', 'conversations', 'messages'])
    assert.throws(() => verifyBusiness({ ...good, [key]: [{}] }))

  assert.throws(() =>
    verifyBusiness({
      ...good,
      conversations: [{ ...sampleConversation, resume_id: undefined }],
    }),
  )

  assert.throws(() =>
    verifyBusiness({
      ...good,
      conversations: [{ ...sampleConversation, updated_at: 'invalid' }],
    }),
  )
})

test('专用账号验证实际 RPC 参数和 Edge 读取，接口异常也释放测试会话', async (t) => {
  const { business } = await import('../../scripts/deployment/verify-http.mjs')

  const env = {
    SUPABASE_PROJECT_REF: 'fixture',
    SUPABASE_PUBLISHABLE_KEY: 'test',
    SMOKE_EMAIL: 'smoke@example.invalid',
    SMOKE_PASSWORD: 'fixture',
  }

  let logout = 0,
    badArchive = false,
    reportResumeId = resumeId,
    cards = [sampleCard]

  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const parsed = new URL(url)
    const name = parsed.pathname.split('/').at(-1)

    if (name in businessProjections)
      assert.equal(parsed.searchParams.get('select'), businessProjections[name])
    if (name === 'ai_conversations')
      assert.equal(
        parsed.searchParams.get('select'),
        'id,title,resume_id,created_at,updated_at',
      )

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
      assert.deepEqual(JSON.parse(init.body), {
        p_keyword: '',
        p_resume_ids: [resumeId],
        p_status: 'all',
        p_page: 1,
      })
    if (name === 'list_history_version_page')
      assert.equal(JSON.parse(init.body).p_page, 0)
    if (name === 'list_experience_sources') {
      assert.deepEqual(JSON.parse(init.body), {
        p_query: '',
        p_kind: null,
        p_offset: 0,
      })

      return Response.json(badArchive ? [{}] : [{ items: [], total: 0 }])
    }
    if (name === 'experience-sources') {
      const { action, sourceId } = JSON.parse(init.body)

      assert.equal(action, 'read')
      assert.match(sourceId, /^[0-9a-f-]{36}$/)

      return Response.json({ code: 'source_not_found' }, { status: 404 })
    }

    return Response.json(
      {
        resume_config: [{ resume_id: resumeId }],
        ai_conversations: [sampleConversation],
        get_share_management_cards: cards,
        list_history_version_page: { items: [{ version_no: 1 }] },
        ai_messages: [{ revision: 0 }],
        get_tracker_job_page: [
          { id: resumeId, created_at: '2026-12-31T00:00:00Z' },
        ],
        ats: [{ resume_id: reportResumeId }],
      }[name],
    )
  })

  await business(env)
  cards = []
  await assert.rejects(business(env), /未读到测试分享/)
  cards = [sampleCard]
  reportResumeId = sampleConversation.id
  await assert.rejects(business(env), /ATS/)
  reportResumeId = resumeId
  badArchive = true
  await assert.rejects(business(env), /职业档案/)
  assert.equal(logout, 4)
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

test('正式构建只接受 Production 提供的目标项目和有效公开密钥', async () => {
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

const newRpc = `
  create function public.summary(owner_id uuid, labels text[])
  returns table(title text) language sql as $body$
    select '-- drop table public.notes; /*'::text;
  $body$;
`

test('注释、字符串和函数定义里的语句不当成迁移时实际执行的命令', () => {
  checkMigration(`
    -- 不 drop 旧字段
    /* 外层 /* 嵌套 */ revoke */
    insert into public.notes values ('rename', 'delete from public.notes');
    create function public.clear_note() returns void language sql as $$
      update public.notes set title = '';
    $$;
  `)

  assert.throws(
    () => checkMigration("select '--'; drop table public.notes"),
    /维护窗口/,
  )

  assert.throws(
    () => checkMigration("select '/*'; delete from public.notes; select '*/'"),
    /维护窗口/,
  )

  checkMigration(
    'with ready as (select 1) insert into public.notes select * from ready',
  )

  assert.throws(
    () => checkMigration("select 'private-value", 'new.sql'),
    (error) => {
      assert.match(error.message, /new.sql.*无法解析/)
      assert.doesNotMatch(error.message, /private-value/)

      return true
    },
  )
})

test('同一迁移允许新 RPC 收回默认权限、显式授权和新列单独授权', () => {
  checkMigration(
    newRpc +
      `
    revoke all on function public.summary(uuid, text[]) from public, anon, authenticated;
    grant execute on function public.summary(uuid, text[]) to authenticated;
    alter table public.resume_shares add column settings_revision bigint not null default 0;
    grant select (settings_revision) on public.resume_shares to authenticated;
    create table public.notes (title text);
    alter table public.notes enable row level security;
    revoke all on public.notes from anon;
    grant select, insert on public.notes to authenticated;
  `,
  )
})

test('新增对象不能掩盖旧对象、重载、转授权或匿名授权', () => {
  for (const sql of [
    'grant execute on function public.summary(uuid, text) to authenticated',
    'grant execute on function other.summary(uuid, text[]) to authenticated',
    'grant execute on function public.summary(uuid, text[]), public.old() to authenticated',
    'grant execute on function public.summary(uuid, text[]) to authenticated, public',
    'grant execute on function public.summary(uuid, text[]) to anon',
    'grant execute on function public.summary(uuid, text[]) to authenticated with grant option',
    'grant execute on all functions in schema public to authenticated',
    'create table public.logs (id int); grant select on public.logs to authenticated',
    'grant select on public.resume_config to authenticated',
    'alter table public.t add column note text; grant select(note,owner) on public.t to authenticated',
    'alter table public.t add column if not exists note text; grant select(note) on public.t to authenticated',
    'create table if not exists public.t (id int); revoke all on public.t from authenticated',
    'create or replace function public.old() returns int language sql as $$select 1$$; revoke all on function public.old() from public',
    'grant authenticated to anon',
    'alter default privileges grant execute on functions to public',
    'with gone as (delete from public.t returning *) select * from gone',
    'insert into public.t values (1) on conflict (id) do update set id = 2',
    'do $$begin delete from public.t; end$$',
  ])
    assert.throws(() => checkMigration(newRpc + sql), /维护窗口/, sql)
})

test('正式域名一致才允许继续，记录仅包含四个发布字段', () => {
  const old = { id: 'dpl_1' }
  const next = { id: 'dpl_2' }

  assert.equal(agreedDeployment([old, old, old]), old)
  assert.throws(() => agreedDeployment([next, old, old]))
  assert.throws(() => agreedDeployment([]))

  const record = manifest(sha, next.id, '1.0.1')

  assert.deepEqual(Object.keys(record), [
    'sha',
    'deployment_id',
    'promoted_at',
    'version',
  ])

  assert.equal(record.deployment_id, next.id)
  assert.equal(record.sha, sha)
  assert.ok(Date.parse(record.promoted_at))
})

test('远端未知迁移、同版异名、预演偏差和迁移未完成均报错，已生效迁移跳过', (t) => {
  // 固定一条可增量执行的迁移。工作树末项也可能是只能在维护窗口执行的收权。
  const original = process.cwd()
  const fixture = mkdtempSync(join(tmpdir(), 'gresume-ledger-'))

  t.after(() => {
    process.chdir(original)
    rmSync(fixture, { recursive: true, force: true })
  })

  process.chdir(fixture)
  mkdirSync('supabase/migrations', { recursive: true })

  writeFileSync(
    'supabase/migrations/20010101000000_base.sql',
    'create table public.a (id int);',
  )

  const next = 'supabase/migrations/20010102000000_field.sql'

  writeFileSync(next, 'alter table public.a add column name text;')

  const files = migrationFiles()

  const rows = files.map((file) => ({
    version: file.slice(0, 14),
    name: file.slice(15, -4),
  }))

  const prior = rows.slice(0, -1)

  assert.throws(() => pendingFiles(files, [...prior, { version: 'unknown' }]))
  assert.throws(() => pendingFiles(files, [{ ...rows[0], name: 'other' }]))

  const preview = { dryRun: true, migrations: [], roles: [], seeds: [] }

  assert.throws(() => verifyDryRun({ ...preview, roles: ['admin'] }, []))
  assert.throws(() => verifyDryRun(preview, [files.at(-1)]))

  let pushes = 0
  let applied = prior

  const call = (_db, cmd, ...args) => {
    if (cmd === 'query') return applied
    if (args.includes('--dry-run'))
      return { ...preview, migrations: files.slice(applied.length) }

    pushes++
  }

  assert.throws(
    () =>
      database(call, () => {
        throw Error('旧提交')
      }),
    /旧提交/,
  )

  assert.equal(pushes, 0)
  assert.throws(() => database(call, () => {}), /迁移未完成/)
  assert.equal(pushes, 1)
  writeFileSync(next, 'drop table public.a;')
  assert.throws(() => database(call, () => {}), /维护窗口/)
  assert.equal(pushes, 1)

  const file = files.at(-1)

  const marked =
    'begin;\n-- release: maintenance\nrevoke delete on public.a from authenticated;\ncommit;'

  writeFileSync(next, marked)

  const plan = inspectPending([file])

  assert.deepEqual(plan.maintenance, [file])
  assert.match(plan.digest, /^[a-f0-9]{64}$/)
  assert.throws(() => database(call, () => {}), /维护窗口/)

  const authorization = sha + ':' + plan.digest

  for (const invalid of ['', sha, 'yes', '0'.repeat(40) + ':' + plan.digest]) {
    assert.throws(() => checkPending([file], sha, invalid), /维护窗口/)
  }

  assert.doesNotThrow(() => checkPending([file], sha, authorization))
  assert.throws(() => checkPending(files, sha, authorization), /维护窗口/)
  writeFileSync(next, marked.replace('delete', 'update'))
  assert.throws(() => checkPending([file], sha, authorization), /维护窗口/)
  writeFileSync(next, marked.replace('commit;', 'commit; drop table public.a;'))
  assert.throws(() => inspectPending([file]), /事务/)
  writeFileSync(next, marked.replace('commit;', "select 'bad;"))
  assert.throws(() => inspectPending([file]), /无法解析/)
  writeFileSync(next, 'revoke delete on public.a from authenticated;')
  assert.throws(() => inspectPending([file]), /维护窗口/)
  assert.equal(pushes, 1)
  applied = rows
  database(call, () => {})
  assert.equal(pushes, 1)
})

test('候选站核实发布标记、入口脚本和拒绝响应，不跟随跨站重定向', async (t) => {
  const origin = 'https://candidate.vercel.app'
  const headers = { 'x-vercel-protection-bypass': 'fixture' }

  const responses = {
    '/gresume-release.json': () => Response.json({ sha, run: '42' }),
    '/': () =>
      new Response('<h1 id="home-title"><script src="/assets/site.js">'),
    '/workspace': () =>
      new Response(
        '<div id="workspace-opening"><script src="/assets/site.js">',
      ),
    '/assets/site.js': () =>
      new Response('js', { headers: { 'content-type': 'text/javascript' } }),
    '/api/experience-file-view': () =>
      Response.json({ error: '请先登录后查看资料。' }, { status: 401 }),
  }

  const saved = process.env

  process.env = { ...saved, GITHUB_SHA: sha, GITHUB_RUN_ID: '42' }

  t.after(() => {
    process.env = saved
  })

  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(new URL(url).origin, origin)
    assert.equal(init.headers['x-vercel-protection-bypass'], 'fixture')
    assert.equal(init.redirect, 'manual')

    return responses[new URL(url).pathname]()
  })

  await verifySite(origin, headers)

  for (const [path, failed] of Object.entries({
    '/': () => new Response('200'),
    '/workspace': () => Response.redirect('https://wrong.invalid'),
    '/assets/site.js': () => new Response('html'),
    '/api/experience-file-view': () => Response.json({}),
    '/gresume-release.json': () => Response.json({ sha, run: '41' }),
  })) {
    const ok = responses[path]

    responses[path] = failed
    await assert.rejects(verifySite(origin, headers))
    responses[path] = ok
  }
})

test('演练基线取自 Git，只有末尾新增的文件进入旧数据升级', () => {
  const head = git('rev-parse', 'HEAD')

  const files = git('ls-tree', '--name-only', head + ':supabase/migrations')
    .split('\n')
    .filter((file) => file.endsWith('.sql'))

  assert.equal(upgradeBase(head, files), files.length)
  assert.equal(upgradeBase('0'.repeat(40), files), files.length)
  assert.throws(() => upgradeBase('000', files))

  assert.equal(
    upgradeBase(head, [...files, '20990101000000_extra.sql']),
    files.length,
  )

  assert.throws(() => upgradeBase(head, files.slice(1)), /末尾追加/)
  assert.throws(() => upgradeBase('not-a-ref', files))
})

test('维护授权覆盖协作、精简迁移以及岗位和投递写入升级', () => {
  const files = migrationFiles().filter(
    (file) => file.slice(0, 14) > '20261224091900',
  )

  const plan = inspectPending(files)

  assert.equal(files.length, 70)
  assert.equal(files[0], '20261229010000_resume_yjs_states.sql')
  assert.equal(files.at(-1), '20270102065604_ai_connections.sql')

  assert.deepEqual(
    plan.maintenance,
    files.filter(
      (file) =>
        ![
          '20261230070000_yjs_peer_priority.sql',
          '20270102065604_ai_connections.sql',
        ].includes(file),
    ),
  )

  assert.throws(() => checkPending(files), /维护窗口/)

  const incomplete = inspectPending(plan.maintenance)

  assert.throws(
    () => checkPending(files, sha, sha + ':' + incomplete.digest),
    /维护窗口/,
  )

  assert.doesNotThrow(() => checkPending(files, sha, sha + ':' + plan.digest))
})

test('即使检查已通过，生产写入仍拒绝过期的 main 和非 push 触发', (t) => {
  const home = mkdtempSync(join(tmpdir(), 'gresume-head-'))

  t.after(() => rmSync(home, { recursive: true, force: true }))

  const head = git('rev-parse', 'HEAD')

  const env = {
    GITHUB_SHA: head,
    GITHUB_REPOSITORY: '506-FETL/resume',
    GITHUB_REF: 'refs/heads/main',
    GITHUB_EVENT_NAME: 'push',
    GITHUB_REF_PROTECTED: 'true',
    RUNNER_ENVIRONMENT: 'github-hosted',
    GH_TOKEN: 'fixture',
    PATH: home,
    HOME: home,
  }

  const reply = (sha) =>
    writeFileSync(join(home, 'gh'), '#!/bin/sh\necho ' + sha + '\n', {
      mode: 0o700,
    })

  reply(head)
  checkMain(env)

  assert.throws(() =>
    checkMain({ ...env, GITHUB_EVENT_NAME: 'workflow_dispatch' }),
  )

  reply('0'.repeat(40))
  assert.throws(() => checkMain(env), /提交已过期/)
})
