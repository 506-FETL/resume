import { createDeepSeek } from '@ai-sdk/deepseek'
import {
  createUIMessageStream,
  jsonSchema,
  readUIMessageStream,
  stepCountIs,
  tool,
  ToolLoopAgent,
} from 'ai'
import { getToolName, isToolUIPart } from 'ai'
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

      const provider = createDeepSeek({
        // 真正鉴权由 requestLLM 交给现有代理；浏览器不持有模型密钥。
        apiKey: 'handled-by-llm-proxy',
        fetch: async (_url, init) =>
          turn.request(
            JSON.parse(init?.body as string),
            init?.signal ?? signal,
          ),
      })

      const agent = new ToolLoopAgent({
        model: provider(model),
        tools,
        stopWhen: stepCountIs(maxSteps),
        maxRetries: 0,
        maxOutputTokens,
        prepareStep: ({ messages }) => turn.prepareStep({ messages }),
        ...(!thinking ? { temperature: 0 } : {}),
        providerOptions: {
          deepseek: { thinking: { type: thinking ? 'enabled' : 'disabled' } },
        },
        onStepFinish: ({ usage }) =>
          turn.onUsage({
            inputTokens: usage.inputTokens,
            outputTokens: usage.outputTokens,
            totalTokens: usage.totalTokens,
            reported: reportedUsage(usage),
          }),
        onFinish: ({ steps, finishReason }) =>
          turn.onFinish(steps.length, finishReason),
      })

      const result = await agent.stream({
        messages: turn.messages,
        abortSignal: signal,
      })

      writer.merge(
        result.toUIMessageStream({
          sendReasoning: true,
          // SDK 同样用此回调格式化工具错误；工具失败由模型继续处理。
          onError: (error) =>
            error instanceof Error ? error.message : '回复失败',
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
