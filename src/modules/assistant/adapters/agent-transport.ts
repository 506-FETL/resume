import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import {
  createUIMessageStream,
  getToolName,
  isToolUIPart,
  jsonSchema,
  readUIMessageStream,
  stepCountIs,
  streamText,
  tool,
} from 'ai'
import type { AgentTransport } from '../application/agent/agent-loop/transport'
import { serializeAiToolValue } from '@/modules/model/contracts/serialize-tool-value'
import { toMessageParts, type AgentUIMessage } from './message-parts'
import { reportedUsage } from './reported-usage'

export const streamAgent: AgentTransport = async function* ({
  model,
  signal,
  thinking,
  maxSteps,
  maxOutputTokens,
  prepare,
  onError,
  onReadError,
}) {
  const stream = createUIMessageStream<AgentUIMessage>({
    onError,
    execute: async ({ writer }) => {
      const turn = await prepare({
        activity: (activity) =>
          writer.write({
            type: 'data-skill-activity',
            id: activity.id,
            data: activity,
          }),
        confirming: (toolCallId) =>
          writer.write({
            type: 'data-tool-start',
            id: toolCallId,
            data: { toolCallId },
          }),
      })

      const tools = Object.fromEntries(
        turn.tools.map((definition) => [
          definition.name,
          tool({
            description: `${definition.description}\n作用范围：${definition.policy.scope}；${definition.policy.confirmation === 'required' ? '必须经本轮界面的明确确认后写入。' : '无需写入确认，但不能扩大已授权的读取范围。'}`,
            inputSchema: jsonSchema<Record<string, unknown>>(
              definition.parameters,
            ),

            execute: (input, { toolCallId }) =>
              turn.execute(definition, input, toolCallId),
            toModelOutput: ({ output }) => ({
              type: 'text',
              value: serializeAiToolValue(output),
            }),
          }),
        ]),
      )

      const provider = createOpenAICompatible({
        // 仅复用协议转换。鉴权、地址和实际模型都由代理决定。
        name: 'proxy',
        baseURL: 'https://proxy.invalid/v1',
        includeUsage: true,
        fetch: async (_url, init) =>
          turn.request(
            { ...JSON.parse(init?.body as string), thinking },
            init?.signal ?? signal,
          ),
      })

      const result = streamText({
        model: provider(model),
        messages: turn.messages,
        abortSignal: signal,
        tools,
        stopWhen: stepCountIs(maxSteps),
        maxRetries: 0,
        maxOutputTokens,
        ...(!thinking ? { temperature: 0 } : {}),
        // SDK 默认打印包含模型原文的校验错误，统一由下方消息流报告。
        onError: () => undefined,
        onStepFinish: ({ usage }) =>
          turn.onUsage({
            inputTokens: usage.inputTokens,
            outputTokens: usage.outputTokens,
            totalTokens: usage.totalTokens,
            reported: reportedUsage(usage),
          }),
        onFinish: ({ steps, finishReason, text }) =>
          turn.onFinish(steps.length, finishReason, text),
      })

      writer.merge(
        result.toUIMessageStream({
          sendReasoning: true,
          onError: () => 'AI 输出异常，请重试',
        }),
      )
    },
  })

  for await (const message of readUIMessageStream<AgentUIMessage>({
    stream,
    onError: onReadError,
  })) {
    yield toMessageParts({ getToolName, isToolUIPart }, message)
  }
}
