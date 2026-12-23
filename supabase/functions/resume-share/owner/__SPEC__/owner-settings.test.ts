import { strict as assert } from 'node:assert'
import { updateShareSettings } from '../owner-settings.ts'
import { readShareRequest } from '../../transport/input.ts'

Deno.test(
  '待设密不能误报为服务故障，其他写入失败不透露数据库错误',
  async () => {
    const userId = crypto.randomUUID()
    const supabaseUrl = 'https://example.invalid'
    const shareId = crypto.randomUUID()

    for (const [code, status, result] of [
      ['PS401', 409, 'password_required'],
      ['XX000', 500, 'unexpected'],
    ] as const) {
      const req = new Request(supabaseUrl, {
        method: 'POST',
        headers: { Authorization: 'Bearer fixture.test.only' },
        body: JSON.stringify({
          op: 'update_settings',
          activate: true,
          shareId,
        }),
      })

      let writing = false

      const query = {
        select() {
          return query
        },
        eq() {
          return query
        },
        update(patch: Record<string, unknown>) {
          assert.equal(patch.is_active, true)
          writing = true

          return query
        },
        maybeSingle: () =>
          writing
            ? { data: null, error: { code, message: 'internal' } }
            : { data: { id: shareId }, error: null },
      }

      const admin = {
        from: () => query,
        rpc: () => ({ data: true, error: null }),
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

      assert.equal(writing, true)
      assert.equal(response.status, status)
      assert.deepEqual(await response.json(), { error: result })
    }
  },
)
