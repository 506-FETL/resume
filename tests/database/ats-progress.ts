import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import type { Client } from 'pg'
import { create, edit, read, snapshot, owner, other, patch } from './fixture.ts'

export async function checkAtsProgress(client: Client) {
  await client.query('BEGIN')

  try {
    await client.query('grant usage on schema private to authenticated')

    for (const name of [
      '20261223083000_ats_report_progress',
      '20261223093000_ats_progress_receipts',
      '20261223102000_ats_adoption',
    ]) {
      const script = await readFile(
        new URL('../../supabase/migrations/' + name + '.sql', import.meta.url),
        'utf8',
      )

      await client.query(
        script.replace(/^begin;\s*/i, '').replace(/commit;\s*$/i, ''),
      )
    }

    await client.query('insert into auth.users (id) values ($1), ($2)', [
      owner,
      other,
    ])

    // 在报告写入后抛出真实 SQLSTATE，验证保存点只隔离允许恢复的报告故障。
    await client.query(`
      create function auth.p0_ats_write() returns trigger language plpgsql as $$
      begin
        if tg_table_name = 'ats_progress_receipts' then
          if current_setting('p0.ats_failure', true) is distinct from 'locked' then
            raise exception '不应登记待办';
          end if;
        elsif current_setting('p0.ats_failure', true) = 'locked' then
          raise exception '报告锁超时' using errcode = '55P03';
        elsif current_setting('p0.ats_failure', true) = 'unknown' then
          raise exception '报告约束失败' using errcode = '23514';
        end if;
        return new;
      end;
      $$;
      create trigger p0_ats_failure after update of findings on public.ats
        for each row execute function auth.p0_ats_write();
      create trigger p0_ats_register before insert on private.ats_progress_receipts
        for each row execute function auth.p0_ats_write();
    `)

    await client.query('set local role authenticated')

    const login = (account: string) =>
      client.query("select set_config('request.jwt.claim.sub',$1,true)", [
        account,
      ])

    await login(owner)

    const base = await create(client)
    const original = await read(client, base)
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

    const change = {
      severity: 'high',
      finding: 0,
      index: 0,
      id: 'H',
      expected,
      after: patch.self_evaluation.content,
    }

    const save = (next = change, updatedAt = original.config.updated_at) =>
      client.query(
        'select public.save_resume_with_ats_progress($1,$2,$3,$4,null,$5,$6,$7) as receipt',
        [resume, owner, doc, patch, updatedAt, id, JSON.stringify([next])],
      )

    const pending = async () =>
      (
        await client.query('select * from public.pending_ats_progress($1,$2)', [
          id,
          resume,
        ])
      ).rows

    const recover = (...tickets: string[]) =>
      client.query('select public.recover_ats_progress($1,$2,$3) as result', [
        id,
        resume,
        tickets,
      ])

    async function conflict(attempt: () => Promise<unknown>, code = 'PS409') {
      await client.query('savepoint invalid_progress')
      await assert.rejects(attempt(), { code })
      await client.query('rollback to savepoint invalid_progress')
    }

    const confirm = () =>
      client.query('select public.apply_ats_suggestions($1,$2,$3) as result', [
        id,
        resume,
        JSON.stringify([change]),
      ])

    // 即使没有先前的待办，也不能仅凭过期的网页缓存把未修改的字段记成已完成。
    await conflict(confirm)
    await login(other)
    await conflict(() => save(), '42501')
    await login(owner)
    await conflict(() => save(change, '2025-01-01'), '40001')
    await conflict(() => save({ ...change, after: '与正文不一致' }))

    await conflict(() =>
      save({ ...change, expected: { ...expected, after: '已被改写的建议' } }),
    )

    await client.query("set local p0.ats_failure = 'unknown'")
    await conflict(() => save(), '23514')
    assert.deepEqual(await read(client, base), original)
    assert.deepEqual(await pending(), [])

    const report = async () =>
      (
        await client.query('select findings from public.ats where id = $1', [
          id,
        ])
      ).rows[0].findings

    assert.deepEqual(await report(), findings)
    await client.query("set local p0.ats_failure = ''")
    await client.query('savepoint normal_adoption')

    const accepted = (await save()).rows[0].receipt
    const stored = await read(client, base)

    assert.equal(accepted.resume_id, resume)
    assert.equal(accepted.updated_at, stored.config.updated_at)
    assert.equal(accepted.display_name, stored.config.display_name)
    assert.equal(accepted.ats.status, 'saved')
    assert.equal(stored.config.self_evaluation.content, change.after)
    assert.deepEqual(stored.document.heads, doc.heads)
    assert.deepEqual(accepted.ats.findings, await report())

    assert.deepEqual(accepted.ats.findings.high[0].fix.suggestions, [
      {
        ...expected,
        after: change.after,
        fixed: true,
        requiresUserInput: false,
      },
    ])

    assert.deepEqual((await save()).rows[0].receipt, accepted)
    assert.deepEqual(await read(client, base), stored)
    assert.deepEqual(await pending(), [])
    await client.query('rollback to savepoint normal_adoption')

    await client.query("set local p0.ats_failure = 'locked'")
    await conflict(() => save({ ...change, after: '与正文不一致' }))
    assert.deepEqual(await read(client, base), original)
    assert.deepEqual(await pending(), [])
    assert.equal((await save()).rows[0].receipt.ats.status, 'pending')
    assert.deepEqual(await report(), findings)

    const saved = await read(client, base)
    const [{ ticket }] = await pending()

    assert.deepEqual(await pending(), [
      { ticket, title: '说明成果', available: true },
    ])

    assert.equal((await save()).rows[0].receipt.ats.status, 'pending')
    await client.query("set local p0.ats_failure = ''")

    assert.deepEqual(await pending(), [
      { ticket, title: '说明成果', available: true },
    ])

    assert.deepEqual(await read(client, base), saved)
    await login(other)
    assert.deepEqual(await pending(), [])
    await conflict(() => recover(ticket))
    await login(owner)
    await conflict(() => recover(ticket, randomUUID()))
    await conflict(() => recover(ticket, ticket))
    await client.query('savepoint before_rewrite')

    await client.query(
      'update public.resume_config set self_evaluation = $2 where resume_id = $1',
      [resume, { content: '用户已改写' }],
    )

    assert.deepEqual(await pending(), [
      { ticket, title: '说明成果', available: false },
    ])

    await conflict(() => recover(ticket))

    await conflict(() =>
      client.query('select public.apply_ats_suggestions($1,$2,$3)', [
        id,
        resume,
        JSON.stringify([change]),
      ]),
    )

    await client.query('rollback to savepoint before_rewrite')

    const {
      rows: [{ result }],
    } = await recover(ticket)

    assert.deepEqual(result.high[0].fix.suggestions, [
      { ...expected, after: '新版', fixed: true, requiresUserInput: false },
    ])

    assert.deepEqual(await pending(), [])
    await conflict(() => recover(ticket))
    assert.deepEqual((await confirm()).rows[0].result, result)
    assert.deepEqual(await read(client, base), saved)

    // 手动改写后直接同步，不需要待办。即便字段值相同，也不得指向已调换或隐藏的条目。
    const located = {
      ...expected,
      locate: { path: 'hobbies.hobbies[0].name', entryId: 'first' },
    }

    const {
      rows: [{ id: secondId }],
    } = await client.query(
      'insert into public.ats(resume_id,findings) values ($1,$2) returning id',
      [
        resume,
        {
          ...findings,
          high: [{ ...findings.high[0], fix: { suggestions: [located] } }],
        },
      ],
    )

    const sync = () =>
      client.query('select public.apply_ats_suggestions($1,$2,$3) as result', [
        secondId,
        resume,
        JSON.stringify([{ ...change, expected: located }]),
      ])

    const setEntry = (entryId: string, hidden: boolean) =>
      client.query(
        'update public.resume_config set hobbies=$2 where resume_id=$1',
        [resume, { hobbies: [{ entryId, hidden, name: change.after }] }],
      )

    await setEntry('another', false)
    await conflict(sync)
    await setEntry('first', true)
    await conflict(sync)
    await setEntry('first', false)

    assert.equal(
      (await sync()).rows[0].result.high[0].fix.suggestions[0].fixed,
      true,
    )

    await setEntry('another', false)

    assert.equal(
      (await sync()).rows[0].result.high[0].fix.suggestions[0].fixed,
      true,
    )
  } finally {
    await client.query('ROLLBACK')
  }
}
