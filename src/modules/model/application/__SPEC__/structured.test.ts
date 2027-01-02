import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { requestLLM, callLLM } from '@/modules/model/flows/client'
import {
  parseLlmJsonObject,
  runAtsStructured,
  runJdVariantParse,
  runJdVariantRewrite,
  runJobDescriptionStructured,
} from '@/modules/model/flows/structured'

const { quota, refetch, getSession } = vi.hoisted(() => ({
  quota: vi.fn(),
  refetch: vi.fn(),
  getSession: vi.fn(),
}))

vi.mock('@/modules/model/adapters/connections', () => ({
  connectionHeaders: async () => ({}),
}))

vi.mock('@/lib/transport/supabase/client', () => ({
  default: { auth: { getSession } },
}))

vi.mock('@/modules/model/store/ai-quota', () => ({
  applyAiQuotaReservation: quota,
  refetchAiQuota: refetch,
}))

const request = vi.fn()

function stream(reason: string | null = 'stop', content = '{}') {
  const chunks = [
    { choices: [{ delta: { reasoning_content: '分析' } }] },
    { choices: [{ delta: { content: content.slice(0, 1) } }] },
    { choices: [{ delta: { content: content.slice(1) } }] },
    { choices: [{ delta: {}, finish_reason: reason }] },
  ]

  const body =
    chunks.map((value) => 'data: ' + JSON.stringify(value) + '\n\n').join('') +
    'data: [DONE]\n\n'

  request.mockResolvedValueOnce(
    new Response(body, { headers: { 'Content-Type': 'text/event-stream' } }),
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', request)

  getSession.mockResolvedValue({
    data: { session: { user: { id: 'owner' }, access_token: 'mock' } },
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

it('真实 SSE 解析分别积累推理和内容，结尾立即刷新最后一次通知', async () => {
  stream()

  const update = vi.fn()

  const result = await runAtsStructured(
    {
      rubricVersion: '2.0',
      sections: [],
      scope: {
        evaluatedSections: [],
        ignoredEmptySections: [],
        hasCandidateName: false,
        hasContactMethod: false,
      },
    },
    update,
    { throttleMs: 10000 },
  )

  expect(result).toEqual({
    content: '{}',
    reasoning: '分析',
    finishReason: 'stop',
  })

  expect(update).toHaveBeenLastCalledWith({ content: '{}', reasoning: '分析' })

  expect(JSON.parse(request.mock.calls[0][1].body)).toMatchObject({
    max_tokens: 16384,
    thinking: { type: 'enabled' },
    reasoning_effort: 'low',
    stream: true,
    response_format: { type: 'json_object' },
  })
})

it.each([
  ['length', '长度限制'],
  ['content_filter', '内容过滤'],
  [null, '中断'],
  ['stop', '有效结果'],
] as const)('岗位分析拒绝不完整流 %s', async (reason, message) => {
  stream(reason, ' ')
  await expect(runJobDescriptionStructured({}, 'JD')).rejects.toThrow(message)
})

it('岗位派生和解析均可读回完整输出', async () => {
  stream()
  expect((await runJdVariantParse('开发')).content).toBe('{}')
  stream()

  expect(
    (
      await runJdVariantRewrite({
        resumeJson: {},
        jdText: '开发',
        keywords: ['前端'],
      })
    ).content,
  ).toBe('{}')
})

it('保留请求编号和配额身份，正确区分未登录、额度、附件和上游超时', async () => {
  getSession.mockResolvedValueOnce({ data: { session: null } })
  await expect(requestLLM({})).rejects.toThrow('未登录')
  expect(request).not.toHaveBeenCalled()

  request.mockResolvedValueOnce(
    Response.json(
      { error: 'quota_exceeded', remaining: 0, daily_limit: 10 },
      {
        status: 403,
        headers: {
          'x-ai-quota-remaining': '0',
          'x-ai-quota-daily-limit': '10',
          'x-ai-quota-reset-at': 'time',
        },
      },
    ),
  )

  await expect(requestLLM({ requestId: 'stable' })).rejects.toMatchObject({
    remaining: 0,
    dailyLimit: 10,
    code: 'quota_exceeded',
  })

  expect(request.mock.calls[0][1].headers['X-Request-Id']).toBe('stable')

  expect(quota).toHaveBeenCalledWith(
    expect.objectContaining({ remaining: 0, dailyLimit: 10 }),
    'owner',
  )

  request.mockResolvedValueOnce(
    Response.json({ message: '文件版本无效' }, { status: 400 }),
  )

  await expect(requestLLM({ experienceFiles: [] })).rejects.toThrow(
    '文件版本无效',
  )

  request.mockResolvedValueOnce(
    Response.json({ error: 'upstream_timeout' }, { status: 504 }),
  )

  await expect(requestLLM({})).rejects.toThrow('处理超时')
  request.mockResolvedValueOnce(new Response('bad gateway', { status: 502 }))
  await expect(requestLLM({})).rejects.toThrow('502')
})

it('严格解析完整对象和完整代码块，保留已转义的引号和换行', () => {
  const input = { text: '他说"内容"\n第二行', tags: ['A'] }
  const raw = JSON.stringify(input)

  expect(parseLlmJsonObject(raw)).toEqual(input)
  expect(parseLlmJsonObject('\ufeff```json\n' + raw + '\n```')).toEqual(input)
})

it.each([
  '[]',
  'null',
  '[{}]',
  '说明 {}',
  '```json\n{}',
  '{} {}',
  '{"text":"未结束',
  '{"text":"a"b"}',
  '{"text":"a\nb"}',
  '{"text":"简历原文",}',
])('拒绝不完整或歧义输出，不记录原文 %#', (raw) => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})

  try {
    expect(() => parseLlmJsonObject(raw)).toThrow(
      /^LLM 未返回有效的 JSON 对象，请重试$/,
    )

    expect(log).not.toHaveBeenCalled()
  } finally {
    log.mockRestore()
  }
})

it('缺少余额头的响应不会生成虚假的零余额回执', async () => {
  request.mockResolvedValueOnce(
    new Response('', {
      headers: {
        'x-ai-quota-reset-at': 'time',
        'x-ai-quota-daily-limit': '50',
      },
    }),
  )

  await requestLLM({})
  expect(quota).not.toHaveBeenCalled()
})

it('代理失败释放预扣后不应用旧预扣余额，错误不带上游正文', async () => {
  request.mockResolvedValueOnce(
    new Response('私人正文', {
      status: 503,
      headers: {
        'x-ai-quota-reset-at': '2027-01-01T00:00:00Z',
        'x-ai-quota-daily-limit': '20',
        'x-ai-quota-remaining': '1',
      },
    }),
  )

  await expect(requestLLM({})).rejects.not.toThrow('私人正文')
  expect(quota).not.toHaveBeenCalled()
})

it('预扣后收到流内失败事件会重新核实余额，不重新请求模型', async () => {
  request.mockResolvedValueOnce(
    new Response('data: {"error":{"code":"upstream_timeout"}}\n\n', {
      headers: {
        'x-ai-quota-reset-at': '2027-01-01T00:00:00Z',
        'x-ai-quota-daily-limit': '20',
        'x-ai-quota-remaining': '1',
      },
    }),
  )

  await expect(runJobDescriptionStructured({}, 'JD')).rejects.toThrow()
  expect(quota).toHaveBeenCalledOnce()
  expect(refetch).toHaveBeenCalledOnce()
  expect(request).toHaveBeenCalledOnce()
})

it('逐字节读取跨块 UTF-8、CRLF 和多行数据，忽略注释与用量，收到结束标记就释放连接', async () => {
  const cancel = vi.fn()

  const body =
    ': ping\r\n\r\ndata: {"choices":\r\ndata: [{"delta":{"content":"你好"}}]}\r\n\r\ndata: {"choices":[],"usage":{}}\r\rdata: [DONE]\n\n'

  const stream = new ReadableStream({
    start(controller) {
      for (const byte of new TextEncoder().encode(body))
        controller.enqueue(Uint8Array.of(byte))
    },
    cancel,
  })

  request.mockResolvedValueOnce(new Response(stream))

  const deltas = await callLLM({ messages: [] })
  const values = []

  for await (const delta of deltas) values.push(delta.content)
  expect(values).toEqual(['你好'])
  expect(cancel).toHaveBeenCalledOnce()
  expect(stream.locked).toBe(false)
})

it.each([
  ['data: {"choices":[{"delta":{}}]}\n\n', '中断'],
  ['event: error\ndata: {}\n\n', '错误事件'],
  ['data: {broken}\n\n', '格式错误'],
  ['data: {"error":{"message":"机密"}}\n\n', '响应异常'],
  ['data: {"choices":[{"delta":{"content":4}}]}\n\n', '字段格式错误'],
])('拒绝异常事件 %s', async (body, reason) => {
  request.mockResolvedValueOnce(new Response(body))
  await expect(runJobDescriptionStructured({}, 'JD')).rejects.toThrow(reason)
})

it.each([true, false])('在代理边界转换思考开关 %s', async (thinking) => {
  request.mockResolvedValueOnce(new Response())
  await requestLLM({ thinking })

  expect(JSON.parse(request.mock.calls[0][1].body).thinking).toEqual({
    type: thinking ? 'enabled' : 'disabled',
  })
})

it('消费方提前停止读取会取消底层流并释放读锁', async () => {
  const cancel = vi.fn()

  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(
        new TextEncoder().encode(
          'data: {"choices":[{"delta":{"content":"片段"}}]}\n\n',
        ),
      )
    },
    cancel,
  })

  request.mockResolvedValueOnce(new Response(stream))

  const deltas = await callLLM({ messages: [] })

  for await (const delta of deltas) {
    expect(delta.content).toBe('片段')
    break
  }

  expect(cancel).toHaveBeenCalledOnce()
  expect(stream.locked).toBe(false)
})
