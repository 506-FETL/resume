import assert from 'node:assert/strict'
import type { Client } from 'pg'
import {
  create,
  edit,
  read,
  save as initializeDocument,
  snapshot,
  owner,
  other,
  patch,
} from './fixture.ts'

export async function checkAtsProgress(
  client: Client,
  migrate: (files: string[]) => Promise<void>,
) {
  await client.query('grant usage on schema private to authenticated')

  await client.query('insert into auth.users (id) values ($1), ($2)', [
    owner,
    other,
  ])

  await client.query(`
      create function auth.p0_ats_write() returns trigger language plpgsql as $$
      begin
        if current_setting('p0.ats_failure', true) = 'locked' then
          raise exception '报告锁超时' using errcode = '55P03';
        elsif current_setting('p0.ats_failure', true) = 'unknown' then
          raise exception '报告约束失败' using errcode = '23514';
        end if;
        return new;
      end;
      $$;
      create trigger p0_ats_failure after update of findings on public.ats
        for each row execute function auth.p0_ats_write();
    `)

  await client.query('set local role authenticated')

  const login = (account: string) =>
    client.query("select set_config('request.jwt.claim.sub',$1,true)", [
      account,
    ])

  await login(owner)

  const base = await create(client)
  const initial = await read(client, base)

  // 与编辑器一致，首次初始化单独提交。后续采纳失败时只保留原稿。
  await initializeDocument(client, base)

  const original = await read(client, base)

  assert.deepEqual(original.config, initial.config)
  assert.deepEqual(original.document.heads, snapshot(base).heads)

  const resume = base._metadata.resumeId
  const doc = snapshot(edit(base))

  const expected = {
    locate: { path: 'self_evaluation.content' },
    kind: 'replace_value',
    valueType: 'string',
    before: '原稿',
    after: '参考措辞',
    fixed: false,
  }

  const findings = {
    high: [{ id: 'H', title: '说明成果', fix: { suggestions: [expected] } }],
    medium: [],
    low: [],
  }

  const {
    rows: [{ id }],
  } = await client.query(
    'insert into public.ats(resume_id,findings) values ($1,$2) returning id',
    [resume, findings],
  )

  const legacy = {
    severity: 'high',
    finding: 0,
    index: 0,
    id: 'H',
    expected,
    after: patch.self_evaluation.content,
  }

  const change = {
    id: 'H',
    severity: 'high',
    suggestions: [
      { ...expected, fixed: true, after: patch.self_evaluation.content },
    ],
  }

  const save = (
    next: typeof change | typeof legacy = change,
    updatedAt = original.config.updated_at,
  ) =>
    client.query(
      'select public.save_resume_with_ats_progress($1,$2,$3,$4,$5,$6,$7,$8) as receipt',
      [
        resume,
        owner,
        doc,
        patch,
        original.document.heads,
        updatedAt,
        id,
        JSON.stringify([next]),
      ],
    )

  async function conflict(attempt: () => Promise<unknown>, code = 'PS409') {
    await client.query('savepoint invalid_progress')
    await assert.rejects(attempt(), { code })
    await client.query('rollback to savepoint invalid_progress')
  }

  const pending = async () =>
    (
      await client.query('select * from public.pending_ats_progress($1,$2)', [
        id,
        resume,
      ])
    ).rows

  const upgrade = async (...files: string[]) => {
    await client.query('reset role')
    await migrate(files)
    await client.query('set local role authenticated')
  }

  const repair = '20261229020000_simplify_ats_progress'

  // 在旧协议下实际制造一次报告锁等待，分别升级未补记和已经补记的库。
  await client.query('savepoint old_protocol')
  await client.query("set local p0.ats_failure = 'locked'")
  assert.equal((await save(legacy)).rows[0].receipt.ats.status, 'pending')
  await client.query("set local p0.ats_failure = ''")

  const tasks = await pending()

  assert.equal(tasks.length, 1)
  assert.equal(tasks[0].available, true)

  const recover = () =>
    client.query('select public.recover_ats_progress($1,$2,$3) as result', [
      id,
      resume,
      [tasks[0].ticket],
    ])

  await client.query('savepoint pending_ticket')
  await client.query('reset role')

  await client.query(
    'create temporary table original_ticket as table private.ats_progress_receipts',
  )

  await client.query('set local role authenticated')

  assert.equal(
    (await recover()).rows[0].result.high[0].fix.suggestions[0].fixed,
    true,
  )

  assert.deepEqual(await pending(), [])
  // 从 main 直接升级。显式构造早期版本遗留的已补记回执，不执行废弃的中间迁移。
  await client.query('reset role')

  await client.query(
    'insert into private.ats_progress_receipts select * from original_ticket',
  )

  await client.query('set local role authenticated')
  assert.equal((await pending())[0].available, false)
  await client.query('savepoint fixed_report')
  await client.query('reset role')

  await client.query(
    "update private.ats_progress_receipts set saved_hash = sha256('unrelated'::bytea) where ticket=$1",
    [tasks[0].ticket],
  )

  await upgrade(repair)

  assert.equal(
    (await pending())[0].ticket,
    tasks[0].ticket,
    '不能误清内容不符的回执',
  )

  await client.query('rollback to savepoint fixed_report')
  await upgrade(repair)
  assert.deepEqual(await pending(), [], '升级清理已补记的失效回执')

  await client.query('rollback to savepoint pending_ticket')
  await upgrade(repair)

  const retire = '20261230120000_retire_ats'

  const progress = [
    '20261231002500_retire_yjs_snapshots',
    '20261231009000_ats_progress',
  ]

  await upgrade(retire, ...progress)
  assert.deepEqual(await pending(), tasks, '升级保留仍需补记的原操作')

  assert.equal(
    (await recover()).rows[0].result.high[0].fix.suggestions[0].fixed,
    true,
  )

  assert.deepEqual(await pending(), [])

  await client.query('rollback to savepoint old_protocol')
  await upgrade(repair, retire, ...progress)

  assert.equal(
    (
      await client.query(
        "select to_regprocedure('public.pending_ats_progress(bigint,uuid)') is null as retired",
      )
    ).rows[0].retired,
    true,
  )

  await login(other)

  await conflict(() =>
    client.query('select public.set_ats_suggestions($1,$2,$3)', [
      id,
      resume,
      JSON.stringify([change]),
    ]),
  )

  await conflict(() => save(), '42501')
  await login(owner)
  await conflict(() => save(change, '2025-01-01'), '40001')
  await conflict(() => save({ ...change, id: 'missing' }))

  await client.query('reset role')

  await client.query(
    "insert into public.resume_comment_scopes(kind,owner_user_id,resume_id,anchor_document,document_hash,projection_reference_date) values('working',$1,$2,'{\"nodes\":[]}',repeat('a',64),current_date)",
    [owner, resume],
  )

  await client.query(
    "insert into public.resume_comment_collaboration_sessions(session_id,resume_id,scope_id,owner_user_id,expires_at) select 'active-during-adoption',resume_id,id,owner_user_id,now()+interval '1 hour' from public.resume_comment_scopes where resume_id=$1 and kind='working'",
    [resume],
  )

  const ended = async () => {
    await client.query('reset role')

    const result = await client.query(
      "select revoked_at is not null as ended from public.resume_comment_collaboration_sessions where session_id='active-during-adoption'",
    )

    await client.query('set local role authenticated')

    return result.rows[0].ended
  }

  await client.query('set local role authenticated')

  // 锁超时与约束失败均整笔回滚，不留半提交或待补记回执。
  await client.query("set local p0.ats_failure = 'locked'")
  await conflict(() => save(), '55P03')
  assert.deepEqual(await read(client, base), original)
  assert.equal(await ended(), false)

  await client.query("set local p0.ats_failure = 'unknown'")
  await conflict(() => save(), '23514')
  assert.deepEqual(await read(client, base), original)
  assert.equal(await ended(), false)

  const report = async () =>
    (await client.query('select findings from public.ats where id = $1', [id]))
      .rows[0].findings

  assert.deepEqual(await report(), findings)
  await client.query("set local p0.ats_failure = ''")

  const accepted = (await save()).rows[0].receipt
  const stored = await read(client, base)

  assert.equal(accepted.resume_id, resume)
  assert.equal(accepted.updated_at, stored.config.updated_at)
  assert.equal(accepted.ats.status, 'saved')

  assert.equal(
    stored.config.self_evaluation.content,
    change.suggestions[0].after,
  )

  assert.deepEqual(stored.document.heads, doc.heads)
  assert.deepEqual(accepted.ats.findings, await report())

  assert.deepEqual(
    accepted.ats.findings.high[0].fix.suggestions,
    change.suggestions,
  )

  assert.equal(
    (
      await client.query(
        "select to_regtype('private.ats_suggestion_check') as old",
      )
    ).rows[0].old,
    null,
  )

  assert.equal(await ended(), true)
}
