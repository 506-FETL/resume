import type { TestContext } from 'node:test'
import type { ClientConfig } from 'pg'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { Client } from 'pg'
import { checkAssistantSources } from './assistant-sources.ts'
import { other, owner, waitForLock } from './fixture.ts'

async function migrate(admin: Client, files: string[]) {
  for (const name of files) {
    const file = new URL(
      `../../supabase/migrations/${name}.sql`,
      import.meta.url,
    )

    await admin.query(await readFile(file, 'utf8'))
  }
}

function signIn(client: Client, user: string) {
  return client.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [
    user,
  ])
}

interface CurrentCommand {
  resumeId: string
  operationId: string
  versionId: string
  revision: string
  date: string
}

interface FreezeCommand {
  resumeId: string
  operationId: string
  name: string
  jobId: string | null
  snapshot: unknown
  date: string
}

function command(resumeId: string): FreezeCommand {
  return {
    resumeId,
    operationId: randomUUID(),
    name: '用于正式投递的版本',
    jobId: null,
    snapshot: { basics: { name: '待投递' } },
    date: '2026-12-22',
  }
}

async function publish(
  client: Client,
  input: FreezeCommand | CurrentCommand,
  password: string | null = null,
  actor = owner,
) {
  const command = {
    p_operation_id: input.operationId,
    p_resume_id: input.resumeId,
    ...('versionId' in input
      ? {
          p_source_kind: 'current',
          p_version_id: input.versionId,
          p_expected_document_revision: input.revision,
          p_purpose: 'review',
        }
      : {
          p_source_kind: 'freeze',
          p_job_id: input.jobId,
          p_freeze: { versionName: input.name, snapshot: input.snapshot },
          p_purpose: 'application',
        }),
    p_projection_reference_date: input.date,
    p_token: randomBytes(32).toString('hex'),
    p_display_name: '工作简历',
    p_snapshot: {},
    p_template_manifest: {},
    p_anchor_document: { nodes: [] },
    p_document_hash: 'a'.repeat(64),
    p_show_phone: false,
    p_show_email: true,
    p_allow_comments: false,
  }

  await client.query('SET ROLE service_role')

  try {
    const { rows } = await client.query(
      'SELECT public.create_share_once($1,$2,$3) AS receipt',
      [actor, command, password],
    )

    return rows[0].receipt
  } finally {
    await client.query('SET ROLE authenticated')
  }
}

async function freeze(client: Client, input: FreezeCommand) {
  const { record } = await publish(client, input)

  return {
    id: String(record.version_id),
    version_no: record.current_release.source_version_no,
  }
}

async function countFrozen(client: Client, resumeId: string) {
  const { rows } = await client.query(
    `SELECT count(*)::int AS count FROM public.resume_config_versions
      WHERE resume_id = $1 AND status = 'frozen'`,
    [resumeId],
  )

  return rows[0].count
}

async function saveHistory(client: Client, resumeId: string) {
  const { rows } = await client.query(
    `INSERT INTO public.resume_config_versions (
       resume_id, version_name, snapshot, status, projection_reference_date
     ) VALUES ($1,'手动保存','{"manual":true}','frozen',current_date)
     RETURNING id, version_no`,
    [resumeId],
  )

  assert.equal(rows.length, 1)

  return rows[0]
}

export async function checkPublication(
  t: TestContext,
  source: Client,
  options: ClientConfig,
  migrations: { schema: string; base: string[]; updates: string[] },
) {
  // 并发连接需要看到已提交的迁移和夹具。只在本机专用测试集群新建并清理本轮的空库。
  assert.equal(options.host, '127.0.0.1')
  assert.equal(options.database, 'resume_p0')

  const database = 'resume_p0_share_' + randomUUID().replaceAll('-', '')
  const admin = new Client({ ...options, database })
  const first = new Client({ ...options, database })
  const second = new Client({ ...options, database })

  await source.query('CREATE DATABASE ' + database + ' TEMPLATE template0')

  try {
    await admin.connect()
    await admin.query(migrations.schema)
    await migrate(admin, migrations.base)

    const resumeId = randomUUID()

    await admin.query('INSERT INTO auth.users (id) VALUES ($1),($2)', [
      owner,
      other,
    ])

    await admin.query(
      'INSERT INTO public.resume_config (user_id, resume_id) VALUES ($1,$2)',
      [owner, resumeId],
    )

    for (const client of [first, second]) {
      await client.connect()
      await client.query('SET ROLE authenticated')
      await signIn(client, owner)
    }

    await admin.query('GRANT USAGE ON SCHEMA private TO authenticated')
    await migrate(admin, migrations.updates)

    const connections = { admin, first, second }

    await checkActivation(t, connections, resumeId)
    await checkFreeze(t, connections)

    await t.test('普通历史已取号，分享冻结等待提交后取得下一号', () =>
      checkVersionOrder(connections, 'manual'),
    )

    await t.test('分享冻结已锁定简历，普通历史等到冻结提交才取号', () =>
      checkVersionOrder(connections, 'freeze'),
    )

    await t.test('助手重新生成核对原消息和上传预留', () =>
      checkAssistantSources(admin, { ...options, database }),
    )

    await t.test('删除时只核对归属和简历修订，关联数量仅用于展示', async () => {
      await migrate(admin, [
        '20261223070000_confirmed_resume_deletion',
        '20261229131000_confirmed_removal_scope',
        '20261231007000_library_deletion',
      ])

      const id = randomUUID()

      const {
        rows: [{ revision }],
      } = await admin.query(
        'insert into public.resume_config(user_id,resume_id) values ($1,$2) returning updated_at::text as revision',
        [owner, id],
      )

      await admin.query(
        'insert into public.ats(user_id,resume_id) values ($1,$2)',
        [owner, id],
      )

      await signIn(first, owner)

      const read = async () =>
        (
          await first.query(
            'select public.prepare_resume_deletion($1,array[$2::uuid]) as preview',
            [owner, id],
          )
        ).rows[0].preview[id]

      const remove = async (expected = revision) =>
        (
          await first.query(
            'select public.delete_confirmed_resumes($1,$2) as receipt',
            [owner, JSON.stringify([{ id, revision: expected }])],
          )
        ).rows[0].receipt

      const original = await read()

      assert.deepEqual(original, {
        jobs: 0,
        versions: 0,
        comments: 0,
        shares: 0,
      })

      await admin.query(
        "insert into public.company(user_id,resume_id,company,position,location) values ($1,$2,'公司','岗位','北京')",
        [owner, id],
      )

      assert.deepEqual(await remove('2000-01-01'), [{ id, status: 'changed' }])

      const confirmed = await read()

      assert.equal(confirmed.jobs, 1)
      await signIn(first, other)
      assert.equal(await read(), undefined)
      await assert.rejects(remove(), { code: '42501' })
      await signIn(first, owner)

      await admin.query(
        "update public.ats set summary='{}'::jsonb where resume_id=$1",
        [id],
      )

      assert.deepEqual(await remove(), [{ id, status: 'removed' }])

      assert.deepEqual(await remove(), [{ id, status: 'unavailable' }])
    })
  } finally {
    await Promise.allSettled([first.end(), second.end(), admin.end()])
    await source.query('DROP DATABASE ' + database)
  }
}

interface Connections {
  admin: Client
  first: Client
  second: Client
}

async function checkVersionOrder(
  { admin, first, second }: Connections,
  leader: 'manual' | 'freeze',
) {
  const resumeId = randomUUID()
  const request = command(resumeId)
  const { rows } = await second.query('SELECT pg_backend_pid() AS pid')

  await admin.query(
    'INSERT INTO public.resume_config (user_id,resume_id) VALUES ($1,$2)',
    [owner, resumeId],
  )

  type Saved = { id: string; version_no: number }

  let pending: Promise<PromiseSettledResult<Saved>[]> | undefined
  let earlier: Saved

  await first.query('BEGIN')

  try {
    if (leader === 'manual') {
      earlier = await saveHistory(first, resumeId)
      pending = Promise.allSettled([freeze(second, request)])
      await waitForLock(first, rows[0].pid)
    } else {
      // 在冻结已锁父行但尚未插入版本的窗口，抢先发起普通写入。
      // 老触发器会占住同一个版本号再等外键，导致下一条冻结语句死锁。
      const locked = await first.query(
        'SELECT resume_id FROM public.resume_config WHERE resume_id=$1 FOR UPDATE',
        [resumeId],
      )

      assert.equal(locked.rowCount, 1)
      pending = Promise.allSettled([saveHistory(second, resumeId)])
      await waitForLock(first, rows[0].pid)
      earlier = await freeze(first, request)
    }

    await first.query('COMMIT')
  } catch (error) {
    await first.query('ROLLBACK')
    await pending

    throw error
  }

  const [later] = await pending

  if (later.status === 'rejected') throw later.reason

  assert.equal(earlier.version_no, 2)
  assert.equal(later.value.version_no, 3)
  assert.notEqual(earlier.id, later.value.id)

  const frozenId = leader === 'freeze' ? earlier.id : later.value.id

  assert.equal((await freeze(second, request)).id, frozenId)

  const { rows: versions } = await first.query(
    `SELECT id, version_no, version_name, snapshot FROM public.resume_config_versions
     WHERE resume_id=$1 AND status='frozen' ORDER BY version_no`,
    [resumeId],
  )

  assert.deepEqual(
    versions.map((row) => row.id),
    [earlier.id, later.value.id],
  )

  assert.deepEqual(
    versions.map((row) => row.version_no),
    [2, 3],
  )

  const [frozen, manual] = leader === 'freeze' ? versions : versions.reverse()

  assert.equal(frozen.version_name, request.name)
  assert.deepEqual(frozen.snapshot, request.snapshot)
  assert.equal(manual.version_name, '手动保存')
  assert.deepEqual(manual.snapshot, { manual: true })
}

async function checkActivation(
  t: TestContext,
  { admin, first, second }: Connections,
  resumeId: string,
) {
  const {
    rows: [version],
  } = await first.query(
    `select v.id,v.document_revision,v.projection_reference_date::text as date
       from public.resume_config c join public.resume_config_versions v on v.id=c.current_version_id
       where c.resume_id=$1`,
    [resumeId],
  )

  const current = (): CurrentCommand => ({
    operationId: randomUUID(),
    resumeId,
    versionId: version.id,
    revision: version.document_revision,
    date: version.date,
  })

  async function savePassword(
    id: string,
    revision: number,
    hash: string | null,
  ) {
    await admin.query('SET ROLE service_role')

    try {
      const { rows } = await admin.query(
        'select public.save_share_settings($1,$2,$3,$4) as result',
        [owner, id, revision, { password_hash: hash }],
      )

      return rows[0].result
    } finally {
      await admin.query('RESET ROLE')
    }
  }

  const change = async (
    client: Client,
    id: string,
    revision: number,
    action: string,
    requirePassword = false,
  ) =>
    (
      await client.query(
        'select public.change_share_state($1,$2,$3,$4) as result',
        [id, revision, action, requirePassword],
      )
    ).rows[0].result

  await t.test(
    '当前稿链接跨端停用和启用，过期修订与非所有者不能更改状态',
    async () => {
      const { record } = await publish(first, current())
      const { id, settings_revision: revision } = record

      assert.equal(String(record.version_id), version.id)
      assert.equal(await countFrozen(first, resumeId), 0)

      const disabled = await change(first, id, revision, 'disable')

      assert.equal(disabled.is_active, false)

      await assert.rejects(change(second, id, revision, 'enable'), {
        code: 'PS409',
      })

      try {
        await signIn(second, other)

        await assert.rejects(
          change(second, id, disabled.settings_revision, 'enable'),
          { code: 'PS409' },
        )
      } finally {
        await signIn(second, owner)
      }

      const enabled = await change(
        second,
        id,
        disabled.settings_revision,
        'enable',
      )

      assert.equal(enabled.is_active, true)
      assert.equal(enabled.has_password, false)
    },
  )

  await t.test(
    '设密与建链一起生效，重放不清空密码，所有者可显式移除',
    async () => {
      const request = current()
      const { record } = await publish(first, request, 'fixture')

      assert.equal(record.is_active, true)
      assert.equal(record.has_password, true)
      assert.equal('password_hash' in record, false)

      const retry = await publish(second, request)

      assert.equal(retry.replayed, true)
      assert.deepEqual(retry.record, record)

      const updated = await savePassword(
        record.id,
        record.settings_revision,
        null,
      )

      assert.equal(updated.has_password, false)

      assert.equal(
        (await publish(second, request, 'fixture')).record.has_password,
        false,
      )
    },
  )

  await t.test('停用链接选择先设密后，另一端不能绕过待设密状态', async () => {
    const { record } = await publish(first, current())

    const disabled = await change(
      first,
      record.id,
      record.settings_revision,
      'disable',
    )

    const pending = await change(
      first,
      record.id,
      disabled.settings_revision,
      'enable',
      true,
    )

    assert.equal(pending.password_pending, true)

    await assert.rejects(
      change(second, record.id, pending.settings_revision, 'enable'),
      { code: 'PS401' },
    )

    await assert.rejects(
      second.query(
        'UPDATE public.resume_shares SET password_pending=false WHERE id=$1',
        [record.id],
      ),
      { code: '42501' },
    )

    const updated = await savePassword(
      record.id,
      pending.settings_revision,
      'fixture',
    )

    const enabled = await change(
      second,
      record.id,
      updated.settings_revision,
      'enable',
    )

    assert.equal(enabled.has_password, true)
    assert.equal(enabled.is_active, true)
  })
}

async function checkFreeze(
  t: TestContext,
  { admin, first, second }: Connections,
) {
  const resumeId = randomUUID()
  const another = randomUUID()
  const foreign = randomUUID()
  const job = randomUUID()

  await admin.query(
    `INSERT INTO public.resume_config (user_id, resume_id)
       VALUES ($1,$3),($1,$4),($2,$5)`,
    [owner, other, resumeId, another, foreign],
  )

  await admin.query(
    `INSERT INTO public.company (id,user_id,resume_id,company,position,location)
       VALUES ($1,$2,$3,'示例','研发','远程')`,
    [job, owner, resumeId],
  )

  await t.test(
    '建链拒绝匿名、客户端直调、越权、岗位错绑和非法快照',
    async () => {
      const request = command(resumeId)

      assert.equal(
        (
          await admin.query(
            "SELECT has_function_privilege('anon', 'public.create_share_once'::regproc, 'EXECUTE') AS allowed",
          )
        ).rows[0].allowed,
        false,
      )

      await assert.rejects(
        first.query("select public.create_share_once($1,'{}',null)", [owner]),
        { code: '42501' },
      )

      await assert.rejects(freeze(first, command(foreign)), { code: '42501' })
      await assert.rejects(saveHistory(first, foreign), { code: '42501' })

      const {
        rows: [counter],
      } = await admin.query(`
        SELECT prosecdef,
          has_function_privilege('anon', oid, 'EXECUTE') AS anonymous,
          has_function_privilege('authenticated', oid, 'EXECUTE') AS signed_in
        FROM pg_proc WHERE oid='public.set_resume_config_version_no'::regproc
      `)

      assert.deepEqual(counter, {
        prosecdef: false,
        anonymous: false,
        signed_in: false,
      })

      await assert.rejects(freeze(first, { ...command(another), jobId: job }), {
        code: '42501',
      })

      await assert.rejects(freeze(first, { ...request, snapshot: 42 }), {
        code: '22023',
      })

      try {
        await signIn(first, other)
        await assert.rejects(freeze(first, request), { code: '42501' })
      } finally {
        await signIn(first, owner)
      }

      assert.equal(await countFrozen(first, resumeId), 0)
    },
  )

  await t.test(
    '同一冻结操作并发等待后只落一行，响应丢失时重发仍返回旧快照',
    async () => {
      const request = { ...command(resumeId), jobId: job }
      const { rows } = await second.query('SELECT pg_backend_pid() AS pid')
      const before = await countFrozen(first, resumeId)

      await first.query('BEGIN')

      try {
        const saved = await publish(first, request, 'fixture')
        const pending = Promise.allSettled([publish(second, request)])

        await waitForLock(first, rows[0].pid)
        await first.query('COMMIT')

        const [retried] = await pending

        assert.equal(retried.status, 'fulfilled')
        assert.equal(saved.replayed, false)
        assert.equal(retried.value.replayed, true)
        assert.deepEqual(retried.value.record, saved.record)
        assert.equal(saved.record.has_password, true)

        const { rows: versions } = await admin.query(
          `select v.snapshot,v.projection_reference_date::text as date,v.company_id,v.user_id,v.status,v.resume_id,v.version_no,
                  s.id as link,r.id as release
           from public.resume_config_versions v join public.resume_shares s on s.version_id=v.id
           join public.resume_share_releases r on r.share_id=s.id
           where v.id=$1`,
          [saved.record.version_id],
        )

        assert.deepEqual(versions, [
          {
            snapshot: request.snapshot,
            date: request.date,
            company_id: job,
            user_id: owner,
            status: 'frozen',
            resume_id: resumeId,
            version_no: 2,
            link: saved.record.id,
            release: saved.record.current_release_id,
          },
        ])

        assert.equal(await countFrozen(first, resumeId), before + 1)

        await assert.rejects(
          first.query('select public.delete_history_version($1)', [
            saved.record.version_id,
          ]),
          { code: 'PS412' },
        )

        assert.equal(await countFrozen(first, resumeId), before + 1)

        const renamed = await first.query(
          "UPDATE public.resume_config SET display_name='已更名' WHERE resume_id=$1 RETURNING display_name",
          [resumeId],
        )

        assert.equal(renamed.rows[0].display_name, '已更名')

        const stale = await second.query(
          "UPDATE public.resume_config SET display_name='旧修改' WHERE resume_id=$1 AND display_name IS DISTINCT FROM '已更名'",
          [resumeId],
        )

        assert.equal(stale.rowCount, 0)

        const annotated = await first.query(
          "update public.resume_config_versions set description='备注' where id=$1 returning description",
          [saved.record.version_id],
        )

        assert.equal(annotated.rows[0].description, '备注')

        assert.deepEqual((await publish(second, request)).record, saved.record)
      } catch (error) {
        await first.query('ROLLBACK')

        throw error
      }
    },
  )

  await t.test('操作号按账号隔离，同一简历重试沿用原链接和版本', async () => {
    const original = command(resumeId)
    const saved = await publish(first, original)

    const retried = await publish(second, {
      ...original,
      name: '改名',
      snapshot: { changed: true },
    })

    assert.equal(retried.replayed, true)
    assert.deepEqual(retried.record, saved.record)

    const independent = await publish(second, {
      ...original,
      operationId: randomUUID(),
    })

    assert.notEqual(independent.record.version_id, saved.record.version_id)

    try {
      await signIn(second, other)

      const result = await publish(
        second,
        { ...original, resumeId: foreign },
        null,
        other,
      )

      assert.equal(result.record.user_id, other)
      assert.notEqual(result.record.id, saved.record.id)
    } finally {
      await signIn(second, owner)
    }
  })

  await t.test(
    '发布批次写入失败回滚链接和冻结版本，修复后只成功一次',
    async () => {
      const request = command(another)
      const before = await countFrozen(first, another)

      await admin.query(`ALTER TABLE public.resume_share_releases
        ADD CONSTRAINT fail_fixture CHECK (false) NOT VALID`)

      try {
        await assert.rejects(freeze(first, request), { code: '23514' })
        assert.equal(await countFrozen(second, another), before)

        assert.equal(
          (
            await admin.query(
              'select id from public.resume_shares where creation_operation_id=$1',
              [request.operationId],
            )
          ).rowCount,
          0,
        )
      } finally {
        await admin.query(
          'ALTER TABLE public.resume_share_releases DROP CONSTRAINT fail_fixture',
        )
      }

      const saved = await freeze(first, request)

      assert.deepEqual(await freeze(second, request), saved)
      assert.equal(await countFrozen(first, another), before + 1)
    },
  )
}
