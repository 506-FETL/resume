// @vitest-environment jsdom
import { expect, test, vi } from 'vitest'
import { createCitationLinks } from '@/modules/assistant/contracts/citation'
import { bindAssistantAgent } from '@/modules/assistant/application/agent/create-agent'
import { QuotaExceededError } from '@/modules/model/contracts/quota'
import { completeAssistantReply } from '../../run/reply'
import { ExperienceFileTurn } from '../reading/experience-file-input'
import type { AgentTool } from '../tool-registry'
import { message } from './messages'

const runAgent = bindAssistantAgent({
  fileTurn: (conversationId: string) =>
    new ExperienceFileTurn(conversationId, {
      citationUrl: createCitationLinks(location.href).href,
      readVersion: vi.fn(),
      render: vi.fn(),
    }),
  evidenceTools: () => [],
  createTurnRequest: vi.fn(),
})

const history = [message('q', [{ type: 'text', text: '检查简历' }], 'user')]

function stream(delta: Record<string, unknown>, reason = 'stop') {
  const chunk = {
    id: 'chunk',
    model: 'deepseek-v4-pro',
    created: 1,
    object: 'chat.completion.chunk',
    choices: [
      {
        index: 0,
        delta: { role: 'assistant', ...delta },
        finish_reason: reason,
      },
    ],
    usage: {
      prompt_tokens: 100,
      completion_tokens: 8,
      total_tokens: 108,
      completion_tokens_details: { reasoning_tokens: 2 },
    },
  }

  return new Response(
    'data: ' + JSON.stringify(chunk) + '\n\ndata: [DONE]\n\n',
    { headers: { 'Content-Type': 'text/event-stream' } },
  )
}

function invoke() {
  return stream(
    {
      tool_calls: [
        {
          id: 'write',
          type: 'function',
          index: 0,
          function: { name: 'save', arguments: '{}' },
        },
      ],
    },
    'tool_calls',
  )
}

function tool(execute: AgentTool['execute']): AgentTool {
  return {
    name: 'save',
    mode: 'write',
    policy: { scope: 'target-resume', confirmation: 'required' },
    description: '测试保存',
    parameters: { type: 'object', properties: {} },
    execute,
  }
}

function setup() {
  const controller = new AbortController()

  const callbacks = {
    onParts: vi.fn(),
    onUsage: vi.fn(),
    onContextUsage: vi.fn(),
  }

  const target = {
    ownerId: 'owner',
    conversationId: 'thread',
    resumeId: 'active',
  }

  return {
    controller,
    callbacks,
    options: { history, signal: controller.signal, callbacks, target },
  }
}

test('经过真实 SDK 的多轮工具调用保留目标、结算用量和流式结果，下一轮去掉照片', async () => {
  const { options, callbacks } = setup()

  const request = vi
    .fn()
    .mockResolvedValueOnce(invoke())
    .mockResolvedValueOnce(stream({ content: '已完成' }))

  const execute = vi
    .fn()
    .mockResolvedValue({ applied: true, photo: { dataUrl: '不发送' } })

  const parts = await runAgent(options, { request, tools: [tool(execute)] })

  expect(execute).toHaveBeenCalledWith(
    {},
    expect.objectContaining({
      target: options.target,
      signal: options.signal,
      readBudget: expect.any(Object),
    }),
  )

  expect(request).toHaveBeenCalledTimes(2)

  expect(request.mock.calls.map(([body]) => body.thinking)).toEqual([
    false,
    false,
  ])

  expect(JSON.stringify(request.mock.calls[1][0])).not.toContain('不发送')

  expect(parts).toContainEqual(
    expect.objectContaining({
      type: 'tool-call',
      targetResumeId: 'active',
      state: 'result',
    }),
  )

  expect(parts).toContainEqual({ type: 'text', text: '已完成' })

  expect(callbacks.onUsage).toHaveBeenLastCalledWith({
    input: 200,
    output: 16,
    total: 216,
  })

  expect(callbacks.onContextUsage).toHaveBeenLastCalledWith(
    expect.objectContaining({
      estimated: false,
      inputTokens: 100,
      reasoningTokens: 2,
    }),
  )
})

test('工具执行失败保留错误，步数用尽返回已完成的进展', async () => {
  const { options } = setup()

  const parts = await runAgent(
    { ...options, maxSteps: 1 },
    {
      request: async () => invoke(),
      tools: [
        tool(async () => {
          throw Error('保存异常')
        }),
      ],
    },
  )

  expect(parts).toContainEqual(
    expect.objectContaining({
      type: 'tool-call',
      state: 'error',
      result: { error: '保存异常' },
    }),
  )

  expect(parts.at(-1)).toMatchObject({
    type: 'text',
    text: expect.stringContaining('步数上限'),
  })
})

test.each([Error('模型请求超时'), new QuotaExceededError()])(
  '请求失败保留业务错误 $message，不自动重发写入',
  async (error) => {
    const { options } = setup()
    const request = vi.fn().mockRejectedValue(error)

    await expect(runAgent(options, { request, tools: [] })).rejects.toBe(error)

    expect(request).toHaveBeenCalledOnce()
  },
)

test('SDK 拒绝异常帧时保留已显示的文字，日志和保存的错误提示不带原帧', async ({
  onTestFinished,
}) => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})

  onTestFinished(() => log.mockRestore())

  const { options } = setup()

  const invalid = stream({
    content: '原帧私密内容',
    tool_calls: [{ function: { name: 'save', arguments: {} } }],
  })

  const request = async () =>
    new Response(
      'data: {"choices":[{"delta":{"content":"已显示"}}]}\n\n' +
        (await invalid.text()),
      { headers: invalid.headers },
    )

  const result = await completeAssistantReply(
    {
      ...options.target,
      signal: options.signal,
      messageId: 'reply',
      replyTo: 'q',
    },
    {
      generate: (onParts) =>
        runAgent(
          { ...options, callbacks: { onParts } },
          { request, tools: [] },
        ),
      save: async (message) => message,
      now: () => '2026-12-31T00:00:00Z',
    },
  )

  expect(result.kind).toBe('paused')
  expect(result.saved?.parts).toContainEqual({ type: 'text', text: '已显示' })

  expect(result.saved?.parts.at(-1)).toMatchObject({
    text: expect.stringContaining('AI 输出异常，请重试'),
  })

  expect(JSON.stringify(result.saved)).not.toContain('原帧私密内容')
  expect(log).not.toHaveBeenCalled()
})

test.each([
  ['length', '长度限制'],
  ['content_filter', '内容过滤'],
  ['unexpected', '中断'],
])(
  '回复以 %s 结束时保留已显示的片段，不当作完整回答',
  async (reason, message) => {
    const { options, callbacks } = setup()

    const request = vi
      .fn()
      .mockResolvedValue(stream({ content: '部分' }, reason))

    await expect(runAgent(options, { request, tools: [] })).rejects.toThrow(
      message,
    )

    expect(request).toHaveBeenCalledOnce()

    expect(callbacks.onParts).toHaveBeenCalledWith(
      expect.arrayContaining([{ type: 'text', text: '部分' }]),
    )
  },
)

test('只有推理过程而没有回答时不能报成功', async () => {
  const { options } = setup()
  const request = async () => stream({ reasoning_content: '检查字段' })

  await expect(runAgent(options, { request, tools: [] })).rejects.toThrow(
    '有效结果',
  )
})

test('已经取消的轮次不发请求', async () => {
  const { controller, options } = setup()

  controller.abort()

  const request = vi.fn()

  await expect(runAgent(options, { request, tools: [] })).rejects.toMatchObject(
    { name: 'AbortError' },
  )

  expect(request).not.toHaveBeenCalled()
})

test('工具写入后停止回复，保留已完成的写入结果，不再调用模型', async () => {
  const { options, controller, callbacks } = setup()
  const request = vi.fn().mockResolvedValueOnce(invoke())

  const write = tool(async () => {
    controller.abort()

    return { applied: true }
  })

  await expect(
    runAgent(options, { request, tools: [write] }),
  ).rejects.toMatchObject({
    name: 'AbortError',
  })

  expect(request).toHaveBeenCalledOnce()

  expect(callbacks.onParts).toHaveBeenLastCalledWith(
    expect.arrayContaining([
      expect.objectContaining({
        type: 'tool-call',
        state: 'result',
        result: { applied: true },
      }),
    ]),
  )
})

test('开启思考时代理收到布尔开关，思考与最终回复分别展示', async () => {
  const { options } = setup()

  const request = vi
    .fn()
    .mockResolvedValueOnce(
      stream({ reasoning_content: '检查字段', content: '检查完成' }),
    )

  const parts = await runAgent(
    { ...options, thinking: true },
    { request, tools: [] },
  )

  expect(request.mock.calls[0][0]).toMatchObject({ thinking: true })
  expect(parts).toContainEqual({ type: 'reasoning', text: '检查字段' })
  expect(parts).toContainEqual({ type: 'text', text: '检查完成' })
})
