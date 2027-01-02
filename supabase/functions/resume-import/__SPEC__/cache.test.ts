import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.103.0'
import { strict as assert } from 'node:assert'
import { handleImportRequest } from '../handler.ts'
import { authenticateSupabaseUser } from '../../shared/auth/supabase-auth.ts'

Deno.test('已验证账号只查一次身份，未确认邮箱不能使用免费识别', async () => {
  let calls = 0

  const request = new Request('http://localhost', {
    headers: { Authorization: 'Bearer a.b.c' },
  })

  const user = { id: 'user', email_confirmed_at: '', is_anonymous: false }

  const client = {
    auth: {
      getUser: async (jwt: string) => {
        calls++
        assert.equal(jwt, 'a.b.c')

        return { data: { user } }
      },
    },
  }

  const check = async (req = request) =>
    (
      await authenticateSupabaseUser({
        request: req,
        client: client as unknown as SupabaseClient,
        requireConfirmed: true,
      })
    ).userId

  assert.equal(await check(new Request('http://localhost')), null)
  assert.equal(await check(), null)
  user.email_confirmed_at = '2026-12-30'
  assert.equal(await check(), 'user')
  user.is_anonymous = true
  assert.equal(await check(), null)
  assert.equal(calls, 3)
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
          connection: async () => ({ apiKey: 'local', personal: false }),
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
                      basics: {
                        name: { line: 0, text: name },
                        phone: { line: 0, text: '虚构' },
                      },
                      entries: [],
                      sections: [],
                    }),
                  },
                },
              ],
            }),
        },
      )

    const result = await send(' 陈小明 ')

    assert.equal(result.status, 200)

    assert.deepEqual((await result.json()).mapping.basics, {
      name: { line: 0, start: 0, end: 3 },
    })

    assert.equal((await send('其他姓名')).status, 503)
    assert.equal(writes, 1)
  },
)

Deno.test('先检查原文长度和行数，空白与超限内容不占免费额度', async () => {
  let calls = 0

  const send = (text: string) =>
    handleImportRequest(
      new Request('http://localhost', {
        method: 'POST',
        body: JSON.stringify({ text }),
      }),
      {
        connection: async () => ({ apiKey: 'local', personal: false }),
        authenticate: async () => 'user',
        reserve: async () => {
          calls++

          return { state: 'rate_limited' }
        },
        cache: async () => {},
        fetcher: fetch,
      },
    )

  assert.equal((await send('  ')).status, 400)
  assert.equal((await send(Array(401).fill('甲').join('\n'))).status, 413)
  assert.equal((await send('甲'.repeat(18001))).status, 413)
  assert.equal(calls, 0)
  assert.equal((await send(Array(400).fill('甲').join('\n'))).status, 429)
  assert.equal((await send('甲'.repeat(18000))).status, 429)
  assert.equal(calls, 2)
})

Deno.test('自配识别不读写平台缓存，不计免费次数', async () => {
  let platformCalls = 0

  const result = await handleImportRequest(
    new Request('http://localhost', {
      method: 'POST',
      body: JSON.stringify({ text: '陈小明' }),
    }),
    {
      authenticate: async () => 'owner',
      connection: async () => ({ personal: true, apiKey: 'synthetic-key' }),
      reserve: async () => {
        platformCalls++

        return { state: 'rate_limited' }
      },
      cache: async () => {
        platformCalls++
      },
      fetcher: async (_url, init) => {
        assert.equal(
          new Headers(init?.headers).get('authorization'),
          'Bearer synthetic-key',
        )

        return Response.json({
          choices: [
            {
              finish_reason: 'stop',
              message: {
                content: JSON.stringify({
                  basics: { name: { line: 0, text: '陈小明' } },
                  entries: [],
                  sections: [],
                }),
              },
            },
          ],
        })
      },
    },
  )

  assert.equal(result.status, 200)
  assert.equal(platformCalls, 0)
})
