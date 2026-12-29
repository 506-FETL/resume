import assert from 'node:assert/strict'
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
      '20261229010000_resume_yjs_states',
      '20261229020000_simplify_ats_progress',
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

    await conflict(confirm)
    await login(other)
    await conflict(() => save(), '42501')
    await login(owner)
    await conflict(() => save(change, '2025-01-01'), '40001')
    await conflict(() => save({ ...change, after: '与正文不一致' }))

    await conflict(() =>
      save({ ...change, expected: { ...expected, after: '已被改写的建议' } }),
    )

    // 锁超时与约束失败均整笔回滚，不留半提交或待补记回执。
    await client.query("set local p0.ats_failure = 'locked'")
    await conflict(() => save(), '55P03')
    assert.deepEqual(await read(client, base), original)

    await client.query("set local p0.ats_failure = 'unknown'")
    await conflict(() => save(), '23514')
    assert.deepEqual(await read(client, base), original)

    const report = async () =>
      (
        await client.query('select findings from public.ats where id = $1', [
          id,
        ])
      ).rows[0].findings

    assert.deepEqual(await report(), findings)
    await client.query("set local p0.ats_failure = ''")

    // 先写入 Yjs 持久化状态，验证采纳同事务将其清除。
    await client.query(
      "select public.save_resume_yjs_state($1, 'AQID', '{}'::jsonb)",
      [resume],
    )

    const accepted = (await save()).rows[0].receipt
    const stored = await read(client, base)

    assert.equal(accepted.resume_id, resume)
    assert.equal(accepted.updated_at, stored.config.updated_at)
    assert.equal(accepted.ats.status, 'saved')
    assert.equal(stored.config.self_evaluation.content, change.after)
    assert.deepEqual(stored.document.heads, doc.heads)
    assert.deepEqual(accepted.ats.findings, await report())

    const yjsRows = await client.query(
      'select * from public.get_resume_yjs_state($1)',
      [resume],
    )

    assert.equal(yjsRows.rows.length, 0)
  } finally {
    await client.query('ROLLBACK')
  }
}
