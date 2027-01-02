import { strict as assert } from 'node:assert'
import { personalProfile } from '../../../shared/ai-connection.ts'
import { connectionHeader, providers } from '../../../shared/model-contract.ts'
import { testConnection } from '../../connections.ts'

const revision = crypto.randomUUID()

const saved = {
  revision,
  base_url: providers[1].baseUrl,
  model: 'chat',
  fast_model: 'small',
  api_key: 'synthetic-personal',
}

const complete = {
  choices: [{ message: { content: 'OK' }, finish_reason: 'stop' }],
}

Deno.test(
  '兼容地址必须逐字匹配站点许可，测试不跟随跳转，不使用真实资料，快速模型也要通过',
  async () => {
    const custom = { ...saved, base_url: 'https://model.invalid/v1' }

    assert.throws(() => personalProfile(custom, ''), /未获/)

    assert.throws(
      () =>
        personalProfile(
          { ...custom, base_url: custom.base_url + '/other' },
          custom.base_url,
        ),
      /未获/,
    )

    const profile = personalProfile(custom, custom.base_url)
    const models: string[] = []

    await assert.rejects(
      testConnection(
        profile,
        saved.api_key,
        new AbortController().signal,
        async (url, init) => {
          assert.equal(url, custom.base_url + '/chat/completions')
          assert.equal(init?.redirect, 'error')

          const body = JSON.parse(String(init?.body))

          assert.deepEqual(body.messages, [
            { role: 'user', content: 'Reply with OK.' },
          ])

          assert.equal(body.thinking, undefined)
          models.push(body.model)

          return body.model === 'chat'
            ? Response.json(complete)
            : new Response('private', { status: 401 })
        },
      ),
      /small · API Key 无效/,
    )

    assert.deepEqual(models, ['chat', 'small'])
  },
)

Deno.test(
  '代理按账号与确认的连接处理工具和流，个人请求不依赖平台密钥，不进入平台账本',
  async () => {
    const tasks: Promise<unknown>[] = []

    const runtime = globalThis as typeof globalThis & {
      EdgeRuntime?: { waitUntil: (task: Promise<unknown>) => void }
    }

    const originalRuntime = runtime.EdgeRuntime

    runtime.EdgeRuntime = { waitUntil: (task) => tasks.push(task) }

    const originalGet = Deno.env.get
    const originalFetch = globalThis.fetch

    const env: Record<string, string> = {
      SUPABASE_URL: 'http://kong:8000',
      SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service',
    }

    const calls: string[] = []
    let active: typeof saved | null = saved
    let status = 200
    let sent: Record<string, unknown> = {}
    let upstreamKey = ''

    Deno.env.get = (name) => env[name]
    globalThis.fetch = async (input, init) => {
      const request = new Request(input, init)
      const url = new URL(request.url)

      calls.push(url.pathname)

      if (url.pathname === '/auth/v1/user')
        return Response.json({ id: 'owner' })
      if (url.pathname === '/rest/v1/rpc/read_ai_connection') {
        assert.equal((await request.json()).p_user_id, 'owner')

        return Response.json(active)
      }
      if (url.pathname === '/rest/v1/rpc/reserve_ai_credits')
        return Response.json({ ok: true, remaining: 5 })
      if (url.pathname.startsWith('/rest/v1/rpc/'))
        return Response.json({ ok: true })

      sent = await request.json()
      upstreamKey = request.headers.get('Authorization') ?? ''

      if (status !== 200) return new Response('private', { status })
      if (!sent.stream) return Response.json(complete)

      return new Response(
        'data: {"choices":[{"delta":{"content":"OK"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
      )
    }

    try {
      const { handleLLMRequest } = await import('../../handler.ts')

      const send = (revision: string | null, stream = true) =>
        handleLLMRequest(
          new Request('http://localhost/llm-proxy', {
            method: 'POST',
            headers: {
              authorization: 'Bearer sample',
              ...(revision && { [connectionHeader]: revision }),
            },
            body: JSON.stringify({
              messages: [{ role: 'user', content: '测试' }],
              stream,
              thinking: { type: 'enabled' },
              tools: [
                {
                  type: 'function',
                  function: { name: 'lookup', parameters: { type: 'object' } },
                },
              ],
            }),
          }),
        )

      assert.equal((await send(null)).status, 409)

      const response = await send(revision)

      assert.equal(response.status, 200)
      assert.match(await response.text(), /\[DONE\]/)
      assert.equal(response.headers.has('x-ai-quota-remaining'), false)
      assert.equal(upstreamKey, 'Bearer ' + saved.api_key)
      assert.equal(sent.model, 'chat')
      assert.ok(sent.tools)
      assert.ok(!('thinking' in sent))
      assert.ok(calls.includes('/v1/chat/completions'))
      status = 401

      const error = await send(revision)

      assert.equal((await error.json()).error, 'upstream_auth')
      assert.ok(!calls.some((path) => path.includes('credit')))
      active = null
      assert.equal((await send(revision)).status, 409)
      assert.equal((await send(null)).status, 503)
      env.OPENAI_API_KEY = 'platform'
      status = 200

      const platform = await send(null, false)

      assert.equal(platform.status, 200)
      assert.equal(upstreamKey, 'Bearer platform')
      assert.equal(platform.headers.get('x-ai-quota-remaining'), '5')
      assert.ok(calls.some((path) => path.includes('reserve_ai_credits')))
      await Promise.all(tasks)
      assert.ok(calls.some((path) => path.includes('settle_ai_credit_request')))
    } finally {
      runtime.EdgeRuntime = originalRuntime
      Deno.env.get = originalGet
      globalThis.fetch = originalFetch
    }
  },
)

Deno.test(
  '保存先测试，失败不写入，换地址不得复用旧密钥，响应不返回敏感内容',
  async () => {
    const originalGet = Deno.env.get
    const originalFetch = globalThis.fetch

    const env: Record<string, string> = {
      SUPABASE_URL: 'http://kong:8000',
      SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service',
    }

    let writes = 0
    let calls = 0
    let success = false
    const id = crypto.randomUUID()

    const change = {
      id,
      action: 'save',
      name: 'test',
      base_url: saved.base_url,
      model: 'chat',
      fast_model: 'small',
      revision,
    }

    Deno.env.get = (name) => env[name]
    globalThis.fetch = async (input, init) => {
      const request = new Request(input, init)
      const url = new URL(request.url)

      if (url.pathname === '/auth/v1/user')
        return Response.json({ id: 'owner' })
      if (url.pathname === '/rest/v1/rpc/read_ai_connection')
        return Response.json(saved)
      if (url.pathname === '/rest/v1/rpc/write_ai_connection') {
        const args = await request.json()

        assert.equal(args.p_user_id, 'owner')
        assert.equal(args.p_key, null)
        assert.equal(args.p_config.model, 'chat')
        writes++

        return new Response(null, { status: 204 })
      }

      assert.equal(url.origin, 'https://api.openai.com')

      assert.equal(
        request.headers.get('Authorization'),
        'Bearer ' + saved.api_key,
      )

      calls++

      return success
        ? Response.json(complete)
        : new Response('private upstream error', { status: 401 })
    }

    try {
      const { handleLLMRequest } = await import('../../handler.ts')

      const send = (body: object) =>
        handleLLMRequest(
          new Request('http://localhost/llm-proxy/connections', {
            method: 'POST',
            headers: { authorization: 'Bearer sample' },
            body: JSON.stringify(body),
          }),
        )

      assert.equal(
        (await send({ ...change, base_url: providers[0].baseUrl })).status,
        409,
      )

      assert.equal(calls, 0)

      const failure = await send(change)

      assert.equal(failure.status, 400)
      assert.doesNotMatch(await failure.text(), /private|synthetic-personal/)
      assert.equal(writes, 0)
      success = true

      const result = await send(change)

      assert.deepEqual(await result.json(), { ok: true })
      assert.equal(writes, 1)
      assert.equal(calls, 3)
    } finally {
      Deno.env.get = originalGet
      globalThis.fetch = originalFetch
    }
  },
)

Deno.test(
  'OpenAI 连接测试、助手与快速识别共用相应的 GPT 生成参数',
  async () => {
    const { validateRequest, buildUpstreamBody } = await import('../request.ts')

    const { buildImportModelRequest } =
      await import('../../../resume-import/core.ts')

    const profile = personalProfile(
      { ...saved, model: providers[1].model, fast_model: 'gpt-6.3-astra' },
      '',
    )

    const bodies: Record<string, unknown>[] = []

    await testConnection(
      profile,
      saved.api_key,
      new AbortController().signal,
      async (_, init) => {
        bodies.push(JSON.parse(String(init?.body)))

        return Response.json(complete)
      },
    )

    assert.equal(bodies[0].model, 'gpt-6-luna')
    assert.equal(bodies[0].reasoning_effort, 'none')
    assert.equal(bodies[1].reasoning_effort, 'low')
    assert.ok(Number(bodies[1].max_completion_tokens) > 16)

    const request = validateRequest({
      messages: [{ role: 'user', content: '测试' }],
      max_tokens: 800,
      temperature: 0.5,
      tools: [{ type: 'function', function: { name: 'test' } }],
    })

    if (!request.ok) throw Error(request.code)

    const reply = buildUpstreamBody(request, request.messages, profile)

    assert.equal(reply.reasoning_effort, 'none')
    assert.equal(reply.max_completion_tokens, 800)
    assert.ok(reply.tools)

    const imported = buildImportModelRequest([], profile)

    assert.equal(Reflect.get(imported, 'reasoning_effort'), 'low')

    for (const body of [...bodies, reply, imported]) {
      assert.ok(!('max_tokens' in body))
      assert.ok(!('temperature' in body))
      assert.ok(!('thinking' in body))
    }
  },
)
