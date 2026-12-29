import { backgroundFailure } from '@/lib/diagnostics'
import { mergeCompletedTools } from './completed-tools'
import { sourceFingerprint } from './reported-usage'
import type { ContextMessage } from '@/modules/assistant/contracts/model-messages'
import { getSkillReferences } from '@/modules/assistant/skills/references'
import {
  buildSkillCatalogContext,
  createSkillRuntime,
} from '../../skills/runtime'
import type {
  AiContextUsage,
  AiMessagePart,
} from '@/modules/assistant/contracts/types'
import {
  ASSISTANT_MODEL,
  createContextTokenCounter,
  estimateContextTokens,
  MODEL_CONTEXT_LIMITS,
} from '../context/context-budget'
import { createToolReadBudgetTracker } from '../reading/tool-read-budget'
import { createStepContextCompactor } from '../context/step-context'
import { getToolResultState } from '../messages/to-message-parts'
import { toModelMessages } from '../messages/to-model-messages'
import { getTools } from '../tool-registry'
import type {
  AgentDependencies,
  AgentPorts,
  AgentRunOptions,
  AgentUsage,
} from './types'

export async function runAgent(
  ports: AgentPorts,
  options: AgentRunOptions,
  dependencies: AgentDependencies = {},
): Promise<AiMessagePart[]> {
  const {
    history,
    signal,
    thinking = false,
    maxSteps = 12,
    context,
    callbacks = {},
  } = options

  const lastUser = [...history]
    .reverse()
    .find((message) => message.role === 'user')

  const fileTurn =
    dependencies.fileAnswer ??
    ports.fileTurn(
      options.conversationId ?? lastUser?.conversationId ?? '',
      lastUser?.id ?? '',
    )

  const usage: AgentUsage = { input: 0, output: 0, total: 0 }
  const counter = createContextTokenCounter()
  const readBudget = createToolReadBudgetTracker()
  let lastStepMessages: ContextMessage[] = []
  let lastRequestInput: unknown
  let contextUsage: AiContextUsage | undefined

  const reportContext = (
    inputTokens: number,
    estimated: boolean,
    outputTokens?: number,
    reasoningTokens?: number,
  ) => {
    contextUsage = {
      type: 'context-usage',
      targetResumeId: options.target?.resumeId,
      inputTokens,
      outputTokens,
      reasoningTokens,
      estimated,
      model: fileTurn.model ?? ASSISTANT_MODEL,
      sourceFingerprint: sourceFingerprint(options.sources),
    }

    callbacks.onContextUsage?.(contextUsage)
  }

  const completedTools = new Map<
    string,
    Extract<AiMessagePart, { type: 'tool-call' }>
  >()

  const toolTargets = new Map<string, string | null>()

  let toolQueue: Promise<unknown> = Promise.resolve()
  let step = 0
  let failure: unknown
  let requestFailure: unknown
  let reachedStepLimit = false
  let finalParts: AiMessagePart[] = []

  const onError = (error: unknown) => {
    failure ??= error

    return error instanceof Error ? error.message : '回复失败'
  }

  const stream = ports.transport({
    model: ASSISTANT_MODEL,
    maxOutputTokens: MODEL_CONTEXT_LIMITS.outputTokens,
    maxSteps,
    signal,
    thinking,
    onError,
    onReadError: (error) => onError(requestFailure ?? error),
    prepare: async (events) => {
      signal.throwIfAborted()

      const skillRuntime = createSkillRuntime({
        createId: ports.createId,
        signal,
        loaders: dependencies.skillLoaders ?? ports.skillLoaders,
        onActivity: events.activity,
      })

      await fileTurn.attachExplicit(lastUser, options.sources ?? [], signal)

      const skillContext = await skillRuntime.loadExplicit(
        lastUser ? getSkillReferences(lastUser.parts) : [],
      )

      const evidenceTools = ports.evidenceTools(options.sources ?? [], fileTurn)

      const tools = dependencies.fileAnswer
        ? evidenceTools.filter((tool) => tool.name === 'read_experience_source')
        : [
            ...(dependencies.tools ?? getTools()),
            ...(dependencies.tools ? [] : evidenceTools),
            ...skillRuntime.tools,
          ]

      const request = dependencies.request ?? ports.request

      const compactStep = createStepContextCompactor(
        request,
        signal,
        ports.now,
        {
          onCompaction: callbacks.onCompaction,
          skipCompaction: options.skipCompaction,
        },
        counter,
      )

      return {
        tools,
        messages: toModelMessages(
          history,
          {
            instructions: [
              context?.instructions,
              buildSkillCatalogContext(),
              skillContext,
            ]
              .filter(Boolean)
              .join('\n\n'),
            data: context?.data,
          },
          options.summary,
          options.sources ?? [],
          options.target?.resumeId,
        ),

        // 页面只有一个写入确认位；串行执行也保留原工具之间的读写顺序。
        execute(definition, input, toolCallId) {
          const execution = toolQueue.then(async () => {
            signal.throwIfAborted()

            const targetResumeId = options.target?.resumeId ?? null

            toolTargets.set(toolCallId, targetResumeId)

            if (definition.policy.confirmation === 'required') {
              events.confirming(toolCallId)
            }

            let output: unknown

            try {
              output = await definition.execute(input, {
                signal,
                target: options.target,
                readBudget: readBudget.available(),
              })
            } catch (error) {
              output = {
                error: error instanceof Error ? error.message : '工具执行失败',
              }
            }

            readBudget.consume(output)

            completedTools.set(toolCallId, {
              type: 'tool-call',
              toolCallId,
              toolName: definition.name,
              step,
              targetResumeId,
              args: input,
              result: output,
              state: getToolResultState(output),
            })

            return output
          })

          toolQueue = execution.catch(backgroundFailure.projection)

          return execution
        },
        async request(payload, requestSignal) {
          try {
            if (
              new TextEncoder().encode(JSON.stringify(payload)).byteLength >
                MODEL_CONTEXT_LIMITS.requestBytes ||
              payload.messages.length > MODEL_CONTEXT_LIMITS.requestMessages
            )
              throw new Error(
                '本轮完整请求超过处理范围，请缩小材料范围。原记录已保留。',
              )

            lastRequestInput = {
              messages: payload.messages,
              tools: payload.tools,
            }

            readBudget.start(lastRequestInput)
            reportContext(estimateContextTokens(lastRequestInput), true)

            const response = await request(
              fileTurn.withFiles(payload),
              requestSignal,
            )

            if (response.ok) fileTurn.confirmDelivery()

            return response
          } catch (error) {
            requestFailure = error

            throw error
          }
        },
        prepareStep: async (stepOptions) => {
          const prepared = await compactStep(stepOptions)

          lastStepMessages = prepared.messages

          return prepared
        },

        onUsage(stepUsage) {
          const { inputTokens, outputTokens, reasoningTokens } =
            stepUsage.reported

          if (inputTokens != null && !fileTurn.model)
            counter.observe(lastStepMessages, inputTokens, lastRequestInput)

          const reportedInput = inputTokens ?? contextUsage?.inputTokens

          if (reportedInput != null)
            reportContext(
              reportedInput,
              inputTokens == null,
              outputTokens,
              reasoningTokens,
            )

          step++
          usage.input += stepUsage.inputTokens ?? 0
          usage.output += stepUsage.outputTokens ?? 0
          usage.total += stepUsage.totalTokens ?? 0
          callbacks.onUsage?.({ ...usage })
        },

        onFinish(steps, finishReason) {
          reachedStepLimit = steps >= maxSteps && finishReason === 'tool-calls'
        },
      }
    },
  })

  for await (const parts of stream) {
    finalParts = parts.map((part) =>
      part.type === 'tool-call' && toolTargets.has(part.toolCallId)
        ? { ...part, targetResumeId: toolTargets.get(part.toolCallId)! }
        : part,
    )

    finalParts.push(...fileTurn.evidence())

    if (contextUsage) finalParts.push(contextUsage)

    callbacks.onParts?.(finalParts)
  }

  if (contextUsage) {
    finalParts = [
      ...finalParts.filter((part) => part.type !== 'context-usage'),
      contextUsage,
    ]
  }

  if (signal.aborted) {
    // SDK 取消会关闭输出流，但已确认的数据库写入仍可能完成；先保留真实结果再落库。
    await toolQueue

    finalParts = mergeCompletedTools(finalParts, completedTools)

    callbacks.onParts?.(finalParts)
  }

  signal.throwIfAborted()

  if (failure) throw failure
  if (reachedStepLimit) {
    finalParts.push({
      type: 'text',
      text: '（已达到工具调用步数上限，以上为当前进展）',
    })

    callbacks.onParts?.(finalParts)
  }

  return finalParts
}
