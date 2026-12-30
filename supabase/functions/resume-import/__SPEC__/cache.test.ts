import { strict as assert } from 'node:assert'
import { handleImportRequest } from '../handler.ts'
import { verifiedUserId } from '../../shared/auth/supabase-auth.ts'

Deno.test('已验证账号只查一次身份，未确认邮箱不能使用免费识别', async () => {
  let calls = 0

  const request = new Request('http://localhost', {
    headers: { Authorization: 'Bearer token' },
  })

  const user = { id: 'user', email_confirmed_at: '' }

  const client = {
    auth: {
      getUser: async (jwt: string) => {
        calls++
        assert.equal(jwt, 'token')

        return { data: { user } }
      },
    },
  } as unknown as Parameters<typeof verifiedUserId>[1]

  assert.equal(await verifiedUserId(request, client), null)
  user.email_confirmed_at = '2026-12-30'
  assert.equal(await verifiedUserId(request, client), 'user')
  assert.equal(calls, 2)
})

Deno.test(
  '映射通过原文校验后缓存失败仍返回，虚构字段不能进入缓存',
  async () => {
    let writes = 0

    const send = (name: string) =>
      handleImportRequest(
        new Request('http://localhost', {
          method: 'POST',
          body: JSON.stringify({ text: '陈小明' }),
        }),
        {
          apiKey: 'local',
          authenticate: async () => 'user',
          reserve: async () => ({ state: 'reserved' }),
          cache: async () => {
            writes++

            throw new Error('offline')
          },
          fetcher: async () =>
            Response.json({
              choices: [
                {
                  finish_reason: 'stop',
                  message: {
                    content: JSON.stringify({
                      basics: { name: { line: 0, text: name } },
                      entries: [],
                      sections: [],
                    }),
                  },
                },
              ],
            }),
        },
      )

    const result = await send('陈小明')

    assert.equal(result.status, 200)
    assert.equal((await result.json()).mapping.basics.name.line, 0)
    assert.equal((await send('其他姓名')).status, 503)
    assert.equal(writes, 1)
  },
)
