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

async function createLink(client: Client, resumeId: string, activate: boolean) {
  const token = randomBytes(32).toString('hex')

  // 调用方没有消费创建回执。另一个连接只能依靠已提交的记录决定能否启用。
  await client.query(
    `SELECT public.create_resume_share_release(
      c.resume_id, $2, v.id, '{}', '{}', '工作简历',
      'current', null, null, null, null, '{"nodes":[]}', repeat('a', 64),
      v.projection_reference_date, v.document_revision,
      null, null, 'review', true, true, true, $3
    )
    FROM public.resume_config c
    JOIN public.resume_config_versions v ON v.id = c.current_version_id
    WHERE c.resume_id = $1`,
    [resumeId, token, activate],
  )

  return token
}

async function readLink(client: Client, token: string) {
  const { rows } = await client.query(
    'SELECT is_active, has_password FROM public.resume_shares WHERE token = $1',
    [token],
  )

  assert.equal(rows.length, 1)

  return rows[0]
}

function activateLink(client: Client, token: string, active = true) {
  return client.query(
    'UPDATE public.resume_shares SET is_active = $2 WHERE token = $1',
    [token, active],
  )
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

async function freeze(client: Client, input: FreezeCommand) {
  const { rows } = await client.query(
    `SELECT id, resume_id, user_id, company_id, version_no, version_name,
            document_revision, projection_reference_date::text AS date, status, snapshot
     FROM public.freeze_share_version($1,$2,$3,$4,$5,$6)`,
    [
      input.resumeId,
      input.operationId,
      input.name,
      input.jobId,
      input.snapshot,
      input.date,
    ],
  )

  assert.equal(rows.length, 1)

  return rows[0]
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

    const existing = await createLink(first, resumeId, false)

    await migrate(admin, migrations.updates)

    const connections = { admin, first, second }

    await checkActivation(t, connections, resumeId, existing)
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

    await t.test(
      '删除仅复核用户确认范围，关联变化拒绝，ATS 进度变化不影响',
      async () => {
        await migrate(admin, [
          '20261125114300_share_management_paging',
          '20261126075600_share_management_cards',
          '20261223040000_share_creation_checkpoints',
          '20261223050000_share_settings_revision',
          '20261223070000_confirmed_resume_deletion',
          '20261229131000_confirmed_removal_scope',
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

        const remove = async (impact: unknown) =>
          (
            await first.query(
              'select public.delete_confirmed_resumes($1,$2) as receipt',
              [owner, JSON.stringify([{ id, revision, impact }])],
            )
          ).rows[0].receipt

        const original = await read()

        assert.equal(original.jobs, 0)

        await admin.query(
          "insert into public.company(user_id,resume_id,company,position,location) values ($1,$2,'公司','岗位','北京')",
          [owner, id],
        )

        assert.deepEqual(await remove(original), [{ id, status: 'changed' }])

        const confirmed = await read()

        assert.equal(confirmed.jobs, 1)
        await signIn(first, other)
        assert.equal(await read(), undefined)
        await assert.rejects(remove(confirmed), { code: '42501' })
        await signIn(first, owner)

        await admin.query(
          "update public.ats set summary='{}'::jsonb where resume_id=$1",
          [id],
        )

        assert.deepEqual(await remove(confirmed), [{ id, status: 'removed' }])

        assert.deepEqual(await remove(confirmed), [
          { id, status: 'unavailable' },
        ])
      },
    )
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
  existing: string,
) {
  await t.test('已停用旧链接和主动关闭的普通链接仍能启用', async () => {
    assert.deepEqual(await readLink(second, existing), {
      is_active: false,
      has_password: false,
    })

    await activateLink(second, existing)

    assert.deepEqual(await readLink(first, existing), {
      is_active: true,
      has_password: false,
    })

    const token = await createLink(first, resumeId, true)

    await activateLink(first, token, false)
    await activateLink(second, token)

    assert.deepEqual(await readLink(first, token), {
      is_active: true,
      has_password: false,
    })
  })

  await t.test(
    '丢失回执的待设密分享不能跨端启用，单次设密并启用后支持主动移除密码',
    async () => {
      const token = await createLink(first, resumeId, false)

      await assert.rejects(activateLink(second, token), { code: 'PS401' })

      await assert.rejects(
        second.query(
          'UPDATE public.resume_shares SET password_pending=false WHERE token=$1',
          [token],
        ),
        { code: '42501' },
      )

      await assert.rejects(
        admin.query(
          'UPDATE public.resume_shares SET is_active=true,password_hash=null WHERE token=$1',
          [token],
        ),
        { code: 'PS401' },
      )

      assert.deepEqual(await readLink(second, token), {
        is_active: false,
        has_password: false,
      })

      await admin.query(
        "UPDATE public.resume_shares SET password_hash='fixture',is_active=true WHERE token=$1",
        [token],
      )

      assert.deepEqual(await readLink(second, token), {
        is_active: true,
        has_password: true,
      })

      await admin.query(
        'UPDATE public.resume_shares SET password_hash=null WHERE token=$1',
        [token],
      )

      assert.deepEqual(await readLink(second, token), {
        is_active: true,
        has_password: false,
      })
    },
  )

  await t.test('先设密码再启用时仍检查所有者', async () => {
    const token = await createLink(first, resumeId, false)

    await admin.query(
      "UPDATE public.resume_shares SET password_hash='fixture' WHERE token=$1",
      [token],
    )

    try {
      await signIn(second, other)
      assert.equal((await activateLink(second, token)).rowCount, 0)
    } finally {
      await signIn(second, owner)
    }

    assert.deepEqual(await readLink(second, token), {
      is_active: false,
      has_password: true,
    })

    await activateLink(second, token)

    assert.deepEqual(await readLink(first, token), {
      is_active: true,
      has_password: true,
    })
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
    '冻结命令拒绝匿名、越权、岗位错绑和非法快照，私有回执不能由客户端改写',
    async () => {
      const request = command(resumeId)

      assert.equal(
        (
          await admin.query(
            "SELECT has_function_privilege('anon', 'public.freeze_share_version'::regproc, 'EXECUTE') AS allowed",
          )
        ).rows[0].allowed,
        false,
      )

      await assert.rejects(
        first.query('DELETE FROM private.share_freeze_receipts'),
        { code: '42501' },
      )

      await assert.rejects(freeze(first, command(foreign)), { code: 'P0002' })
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
        await signIn(first, '')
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
        const saved = await freeze(first, request)
        const pending = Promise.allSettled([freeze(second, request)])

        await waitForLock(first, rows[0].pid)
        await first.query('COMMIT')

        const [retried] = await pending

        assert.equal(retried.status, 'fulfilled')
        assert.deepEqual(retried.value, saved)
        assert.deepEqual(saved.snapshot, request.snapshot)
        assert.equal(saved.date, request.date)
        assert.equal(saved.company_id, job)
        assert.equal(saved.user_id, owner)
        assert.equal(saved.status, 'frozen')
        assert.equal(saved.resume_id, resumeId)
        assert.equal(saved.version_no, 2)
        assert.equal(await countFrozen(first, resumeId), before + 1)

        await first.query(
          "UPDATE public.resume_config SET display_name='已更名' WHERE resume_id=$1",
          [resumeId],
        )

        assert.deepEqual(await freeze(second, request), saved)
      } catch (error) {
        await first.query('ROLLBACK')

        throw error
      }
    },
  )

  await t.test(
    '账号之间的操作号独立，同账号不同意图或已删除版本不得重放',
    async () => {
      const original = command(resumeId)
      const saved = await freeze(first, original)

      for (const patch of [
        { resumeId: another },
        { name: '其他投递' },
        { snapshot: { changed: true } },
        { date: '2026-12-23' },
        { jobId: job },
      ]) {
        await assert.rejects(freeze(second, { ...original, ...patch }), {
          code: 'PS409',
        })
      }

      const independent = await freeze(second, {
        ...original,
        operationId: randomUUID(),
      })

      assert.notEqual(independent.id, saved.id)

      try {
        await signIn(second, other)

        const otherVersion = await freeze(second, {
          ...original,
          resumeId: foreign,
        })

        assert.equal(otherVersion.user_id, other)
        assert.notEqual(otherVersion.id, saved.id)
      } finally {
        await signIn(second, owner)
      }

      await first.query(
        'DELETE FROM public.resume_config_versions WHERE id=$1',
        [saved.id],
      )

      const before = await countFrozen(first, resumeId)

      await assert.rejects(freeze(second, original), { code: 'PS410' })
      assert.equal(await countFrozen(first, resumeId), before)
    },
  )

  await t.test('回执写入失败回滚版本，同一操作修复后只成功一次', async () => {
    const request = command(another)
    const before = await countFrozen(first, another)

    await admin.query(`ALTER TABLE private.share_freeze_receipts
        ADD CONSTRAINT fail_fixture CHECK (false) NOT VALID`)

    try {
      await assert.rejects(freeze(first, request), { code: '23514' })
      assert.equal(await countFrozen(second, another), before)
    } finally {
      await admin.query(
        'ALTER TABLE private.share_freeze_receipts DROP CONSTRAINT fail_fixture',
      )
    }

    const saved = await freeze(first, request)

    assert.deepEqual(await freeze(second, request), saved)
    assert.equal(await countFrozen(second, another), before + 1)
  })
}
