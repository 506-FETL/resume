import { strict as assert } from 'node:assert'
import { updateShareSettings } from '../owner-settings.ts'
import { readShareRequest } from '../../transport/input.ts'

const userId = crypto.randomUUID()
const shareId = crypto.randomUUID()
const supabaseUrl = 'https://example.invalid'

async function save(settings: Record<string, unknown>, code?: string | null) {
  const req = new Request(supabaseUrl, {
    method: 'POST',
    headers: { Authorization: 'Bearer fixture.test.only' },
    body: JSON.stringify({ op: 'update_settings', shareId, ...settings }),
  })

  const writes: Record<string, unknown>[] = []

  const query = {
    select: () => query,
    eq: () => query,
    maybeSingle: () => ({ data: { id: shareId }, error: null }),
  }

  const admin = {
    from: () => query,
    rpc(name: string, args: Record<string, unknown>) {
      if (name === 'consume_resume_share_owner_write')
        return { data: true, error: null }

      assert.equal(
        name,
        settings.op === 'create_release'
          ? 'create_share_once'
          : 'save_share_settings',
      )

      writes.push(args)

      return code !== undefined
        ? { data: null, error: { code, message: 'internal' } }
        : { data: { settings_revision: 8 }, error: null }
    },
    auth: {
      getClaims: () => ({
        data: {
          header: { alg: 'ES256' },
          claims: {
            sub: userId,
            session_id: crypto.randomUUID(),
            aud: 'authenticated',
            role: 'authenticated',
            iss: supabaseUrl + '/auth/v1',
            exp: Math.floor(Date.now() / 1000) + 100,
          },
        },
        error: null,
      }),
    },
  }

  type Input = Parameters<typeof updateShareSettings>[0]

  const response = await updateShareSettings({
    req,
    admin: admin as unknown as Input['admin'],
    supabaseUrl,
    serviceRoleKey: 'unused',
    context: { log: () => {} } as unknown as Input['context'],
    input: await readShareRequest(req),
    json: (body, status) => Response.json(body, { status }),
  })

  return { writes, status: response.status, body: await response.json() }
}

Deno.test('未核实修订不得改写分享设置，重读后使用服务端修订号', async () => {
  for (const expectedRevision of [undefined, null, -1, 1.5, '7']) {
    assert.deepEqual(await save({ label: '展示', expectedRevision }), {
      writes: [],
      status: 409,
      body: { error: 'revision_required' },
    })
  }

  assert.deepEqual(await save({ label: '展示', expectedRevision: 4 }), {
    writes: [
      {
        p_owner_id: userId,
        p_share_id: shareId,
        p_expected_revision: 4,
        p_patch: { label: '展示' },
        p_activation_operation_id: null,
      },
    ],
    status: 200,
    body: { ok: true, settingsRevision: 8, settings: { settings_revision: 8 } },
  })
})

Deno.test(
  '激活必须同时提交初始修订、设密操作和密码，写入冲突与服务故障分别提示',
  async () => {
    const activationOperationId = crypto.randomUUID()

    const activate = {
      activate: true,
      expectedRevision: 0,
      activationOperationId,
      password: 'test-only',
    }

    for (const invalid of [
      { activationOperationId: undefined },
      { expectedRevision: 1 },
      { password: null },
    ]) {
      assert.deepEqual(await save({ ...activate, ...invalid }), {
        writes: [],
        status: 400,
        body: { error: 'invalid_activation' },
      })
    }

    for (const [code, status, result] of [
      ['PS401', 409, 'password_required'],
      ['PS409', 409, 'share_settings_conflict'],
      ['XX000', 500, 'unexpected'],
    ] as const) {
      const saved = await save(activate, code)

      assert.equal(saved.writes.length, 1)

      const { p_patch, ...args } = saved.writes[0]

      assert.deepEqual(args, {
        p_owner_id: userId,
        p_share_id: shareId,
        p_expected_revision: 0,
        p_activation_operation_id: activationOperationId,
      })

      const patch = p_patch as Record<string, unknown>

      assert.deepEqual(Object.keys(patch), ['password_hash'])

      assert.ok(
        typeof patch.password_hash === 'string' &&
          patch.password_hash &&
          patch.password_hash !== activate.password,
      )

      assert.equal(saved.status, status)
      assert.deepEqual(saved.body, { error: result })
    }
  },
)

Deno.test(
  '发布密码分享只向事务提交哈希，不能跨账号或在密码缺失时创建',
  async () => {
    const body = {
      op: 'create_release',
      ownerId: userId,
      command: { p_operation_id: crypto.randomUUID() },
    }

    assert.equal((await save({ ...body })).status, 400)
    assert.equal((await save({ ...body, password: '' })).status, 400)

    assert.equal(
      (await save({ ...body, password: null, ownerId: crypto.randomUUID() }))
        .status,
      403,
    )

    const { writes, status } = await save({ ...body, password: 'test-only' })

    assert.equal(status, 200)
    assert.equal(writes.length, 1)
    assert.equal(writes[0].p_owner_id, userId)
    assert.deepEqual(writes[0].p_command, body.command)

    assert.ok(
      typeof writes[0].p_password_hash === 'string' &&
        writes[0].p_password_hash !== 'test-only',
    )

    assert.ok(!JSON.stringify(writes).includes('test-only'))
  },
)

Deno.test(
  '建链时版本已变化属于明确冲突，数据库缺失错误码时结果未知',
  async () => {
    const body = {
      op: 'create_release',
      ownerId: userId,
      password: null,
      command: { p_operation_id: crypto.randomUUID() },
    }

    for (const code of ['P0409', 'PS409', '23505']) {
      const { status, body: result } = await save(body, code)

      assert.equal(status, 409)
      assert.deepEqual(result, { error: 'share_changed' })
    }

    for (const code of [null, '']) {
      const { status, body: result } = await save(body, code)

      assert.equal(status, 500)
      assert.deepEqual(result, { error: 'unexpected' })
    }
  },
)
