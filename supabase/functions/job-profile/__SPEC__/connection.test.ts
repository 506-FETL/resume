import { strict as assert } from 'node:assert'
import { connectionHeader } from '../../shared/model-contract.ts'

Deno.test(
  '岗位识别只使用当前个人快速模型，不预扣免费次数或写平台缓存',
  async () => {
    const originalGet = Deno.env.get
    const originalFetch = globalThis.fetch
    const originalServe = Deno.serve
    const revision = crypto.randomUUID()

    const env: Record<string, string> = {
      SUPABASE_URL: 'http://kong:8000',
      SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service',
    }

    let run!: (request: Request) => Promise<Response>
    const calls: string[] = []

    Deno.env.get = (name) => env[name]
    Deno.serve = ((handler: typeof run) => {
      run = handler
    }) as unknown as typeof Deno.serve
    globalThis.fetch = async (input, init) => {
      const request = new Request(input, init)
      const url = new URL(request.url)

      calls.push(url.pathname)

      if (url.pathname === '/auth/v1/user')
        return Response.json({ id: 'owner', email_confirmed_at: '2026-12-30' })
      if (url.pathname === '/rest/v1/rpc/read_ai_connection')
        return Response.json({
          revision,
          base_url: 'https://api.openai.com/v1',
          model: 'chat',
          fast_model: 'gpt-6-luna',
          api_key: 'synthetic',
        })

      assert.equal(request.headers.get('Authorization'), 'Bearer synthetic')

      const body = await request.json()

      assert.equal(body.model, 'gpt-6-luna')
      assert.equal(body.reasoning_effort, 'none')
      assert.equal(body.max_completion_tokens, 1200)
      assert.ok(!('max_tokens' in body))
      assert.ok(!('temperature' in body))
      assert.ok(!('thinking' in body))

      return Response.json({
        choices: [
          {
            finish_reason: 'stop',
            message: { content: JSON.stringify({ company: '示例公司' }) },
          },
        ],
      })
    }

    try {
      await import('../index.ts')

      const response = await run(
        new Request('http://localhost/job-profile', {
          method: 'POST',
          headers: {
            authorization: 'Bearer sample',
            [connectionHeader]: revision,
          },
          body: JSON.stringify({ text: '示例公司 招聘研发人员' }),
        }),
      )

      assert.equal(response.status, 200)
      assert.equal((await response.json()).profile.company, '示例公司')

      assert.deepEqual(calls, [
        '/auth/v1/user',
        '/rest/v1/rpc/read_ai_connection',
        '/v1/chat/completions',
      ])
    } finally {
      Deno.env.get = originalGet
      Deno.serve = originalServe
      globalThis.fetch = originalFetch
    }
  },
)
