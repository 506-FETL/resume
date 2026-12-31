import { strict as assert } from 'node:assert'
import { createStreamingResponse } from '../streaming-response.ts'
import { createCompleteResponse } from '../complete-response.ts'
import { createQuotaLedger } from '../../settlement/ledger.ts'
import type { DeliveryContext } from '../../protocol/types.ts'

function delivery(finish: () => Promise<unknown>) {
  const calls: string[] = []
  const logs: string[] = []

  const context: DeliveryContext['context'] = {
    requestId: 'r',
    durationMs: () => 0,
    edgeRegion: null,
    responseHeaders: () => new Headers(),
    json: (data, status) => Response.json(data, { status }),
    log: (entry) => logs.push(entry.event),
  }

  const admin = {
    rpc(name: string, params: Record<string, string>) {
      assert.equal(params.p_request_id, context.requestId)

      calls.push(
        name + '/' + (params.p_delivery_state ?? params.p_failure_code),
      )

      return finish()
    },
  } as unknown as Parameters<typeof createQuotaLedger>[0]

  const ledger = createQuotaLedger(admin, context)

  ledger.userId = 'u'

  return {
    calls,
    logs,
    ledger,
    context,
    reservationHeaders: new Headers(),
  }
}

const payload = {
  choices: [{ delta: { content: '内容' }, finish_reason: 'stop' }],
}

const answer = 'data: ' + JSON.stringify(payload) + '\n\n'
const done = 'data: [DONE]\n\n'

function stream(text: string, args: ReturnType<typeof delivery>) {
  return createStreamingResponse({
    ...args,
    body: new Response(text).body!,
    signal: new AbortController().signal,
  })
}

Deno.test('流式回答先完成，后台结算失败不会清除正文或再次扣款', async () => {
  const pending = Promise.withResolvers<unknown>()
  const args = delivery(() => pending.promise)
  const response = stream(answer + done, args)

  assert.equal(await response.text(), answer + done)
  assert.deepEqual(args.calls, ['settle_ai_credit_request/completed'])
  pending.resolve({ error: { code: '57014' } })
  await pending.promise
  await Promise.resolve()
  assert.equal(args.calls.length, 2)
  assert.deepEqual(args.logs, ['quota_finalization_failed'])
})

Deno.test('结算暂时失败只重试一次，复用请求编号，成功后不报错', async () => {
  let attempts = 0

  const args = delivery(async () =>
    ++attempts === 1 ? { error: { code: '57014' } } : { data: { ok: true } },
  )

  assert.equal(
    await args.ledger.settle({
      deliveryState: 'completed',
      usage: null,
      finishReason: 'stop',
      upstreamRequestId: null,
    }),
    true,
  )

  assert.equal(attempts, 2)
  assert.deepEqual(args.logs, [])
})

Deno.test('完整 JSON 回答无需等待记账', async () => {
  const pending = Promise.withResolvers<unknown>()
  const args = delivery(() => pending.promise)

  const response = await createCompleteResponse({
    ...args,
    upstream: Response.json({
      choices: [{ message: { content: '内容' }, finish_reason: 'stop' }],
    }),
  })

  assert.equal((await response.json()).choices[0].message.content, '内容')
  assert.deepEqual(args.calls, ['settle_ai_credit_request/completed'])
  pending.resolve({ data: { ok: true } })
})

Deno.test(
  '断流有输出只结算一次，零输出释放预扣，均不伪造正常结束',
  async () => {
    for (const text of ['', answer]) {
      const args = delivery(async () => ({ data: { ok: true } }))
      const result = await stream(text, args).text()

      assert.match(result, /upstream_stream_failed/)
      assert(!result.includes('[DONE]'))

      assert.deepEqual(args.calls, [
        text
          ? 'settle_ai_credit_request/partial'
          : 'release_ai_credit_request/upstream_stream_failed',
      ])
    }
  },
)

Deno.test('模型超时取消尚未返回内容的流，并只释放一次预扣', async () => {
  const args = delivery(async () => ({ data: { ok: true } }))
  let cancelled = false
  const deadline = new AbortController()

  const response = createStreamingResponse({
    ...args,
    signal: deadline.signal,
    body: new ReadableStream<Uint8Array>({
      cancel() {
        cancelled = true
      },
    }),
  })

  deadline.abort(new DOMException('', 'TimeoutError'))
  assert.match(await response.text(), /upstream_timeout/)
  assert.equal(cancelled, true)
  assert.deepEqual(args.calls, ['release_ai_credit_request/upstream_timeout'])
})

Deno.test('非流式 JSON 只有用量没有正文时释放预扣', async () => {
  const args = delivery(async () => ({ data: { ok: true } }))

  const response = await createCompleteResponse({
    ...args,
    upstream: Response.json({ usage: { total_tokens: 3 } }),
  })

  assert.equal(response.status, 502)

  assert.deepEqual(args.calls, [
    'release_ai_credit_request/upstream_empty_response',
  ])
})
