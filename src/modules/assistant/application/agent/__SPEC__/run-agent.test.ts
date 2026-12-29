// @vitest-environment jsdom
import { expect, test, vi } from 'vitest'
import { createCitationLinks } from '@/modules/assistant/contracts/citation'
import { bindAssistantAgent } from '@/modules/assistant/application/agent/create-agent'
import { ExperienceFileTurn } from '../reading/experience-file-input'
import type { AgentTool } from '../tool-registry'
import { message } from './messages'

const runAgent = bindAssistantAgent({
  fileTurn: (conversationId: string, userMessageId: string) =>
    new ExperienceFileTurn(conversationId, userMessageId, {
      citationUrl: createCitationLinks(location.href).href,
      readVersion: vi.fn(),
      render: vi.fn(),
    }),
  evidenceTools: () => [],
  request: vi.fn(),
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

test('请求失败保留原始错误，不自动重发写入', async () => {
  const { options } = setup()
  const request = vi.fn().mockRejectedValue(Error('模型请求超时'))

  await expect(runAgent(options, { request, tools: [] })).rejects.toThrow(
    '模型请求超时',
  )

  expect(request).toHaveBeenCalledOnce()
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
