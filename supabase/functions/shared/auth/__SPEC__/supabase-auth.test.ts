import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.103.0'
import { strict as assert } from 'node:assert'
import {
  authenticateSupabaseUser,
  SupabaseAuthenticationError,
} from '../supabase-auth.ts'

Deno.test(
  '站内请求校验签发方、角色和登录会话，匿名访问不消耗鉴权调用',
  async () => {
    const supabaseUrl = 'http://127.0.0.1:54321'

    const claims = {
      iss: supabaseUrl + '/auth/v1',
      aud: 'authenticated',
      sub: crypto.randomUUID(),
      session_id: crypto.randomUUID(),
      role: 'authenticated',
      exp: Math.floor(Date.now() / 1000) + 600,
      is_anonymous: false,
    }

    let calls = 0

    const client = {
      auth: {
        getClaims: async (jwt: string) => {
          calls++
          assert.equal(jwt, 'a.b.c')

          return { data: { claims, header: { alg: 'ES256' } }, error: null }
        },
      },
    }

    const check = (token: string, apikey = 'sb_publishable_demo') =>
      authenticateSupabaseUser({
        client: client as unknown as SupabaseClient,
        supabaseUrl,
        request: new Request(supabaseUrl, {
          headers: {
            Authorization: 'Bearer ' + token,
            apikey,
          },
        }),
      })

    assert.equal((await check('sb_publishable_demo')).userId, null)

    assert.equal(
      (await check('project.anon.key', 'project.anon.key')).userId,
      null,
    )

    assert.equal(calls, 0)
    assert.equal((await check('a.b.c')).userId, claims.sub)
    assert.equal(calls, 1)

    for (const change of [
      { iss: 'https://other.invalid/auth/v1' },
      { session_id: '' },
      { role: 'service_role' },
      { is_anonymous: true },
    ]) {
      const previous = { ...claims }

      Object.assign(claims, change)
      await assert.rejects(check('a.b.c'), SupabaseAuthenticationError)
      Object.assign(claims, previous)
    }
  },
)

Deno.test(
  '本机网关地址与端口不同，由本项目 Auth 核验用户，失效令牌被拒绝',
  async () => {
    const uid = crypto.randomUUID()

    const check = (valid: boolean) =>
      authenticateSupabaseUser({
        supabaseUrl: 'http://kong:8000',
        request: new Request('http://localhost', {
          headers: { Authorization: 'Bearer a.b.c' },
        }),
        client: {
          auth: {
            getUser: async () => ({
              data: { user: valid ? { id: uid } : null },
              error: valid ? null : Error('invalid'),
            }),
            getClaims: async () => ({ data: null, error: Error('unexpected') }),
          },
        } as unknown as SupabaseClient,
      })

    assert.equal((await check(true)).userId, uid)
    await assert.rejects(check(false), SupabaseAuthenticationError)
  },
)
