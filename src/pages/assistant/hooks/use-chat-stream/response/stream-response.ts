import type {
  AssistantSendTurn,
  SentConversation,
  SendLifecycle,
} from '../types'
import type { AiMessagePart } from '@/modules/assistant/contracts/types'
import { toast } from 'sonner'
import { referenceLabel } from '@/modules/assistant/application/references'
import {
  recordAssistantRunCompaction,
  recordAssistantRunToolResult,
  type AssistantRun,
} from '@/modules/assistant/flows/tools/assistant-run'
import { keepUnsavedReply } from '../../../runtime/message-persistence'
import {
  refreshConversation,
  runAssistantReply,
} from '@/modules/assistant/flows/reply'
import { QuotaExceededError } from '@/modules/model/contracts/quota'
import { refetchAiQuota } from '@/modules/model/store/ai-quota'
import { openUpgradeDialog } from '@/modules/model/store/upgrade-dialog'
import { getErrorMessage } from '@/utils/error'
import { CONVERSATION_TITLE_MAX_LEN } from '../../../const'
import useAssistantStore from '@/modules/assistant/store'

export async function streamAssistantResponse(
  execution: AssistantRun,
  turn: AssistantSendTurn,
  conversation: SentConversation,
  lifecycle: SendLifecycle,
): Promise<'complete' | 'interrupted' | 'paused'> {
  const { trimmed, references, frozenSources } = turn

  const { conversationId, isNewConversation, assistantMessageId, thinking } =
    conversation

  const { ownsView, ownsCurrentRun, finishConversationRun, recoveryEpoch } =
    lifecycle

  const { controller, ownerId, targetResumeId } = execution

  let draft: AiMessagePart[] = []
  let rafId: number | null = null
  let finalUsage: { input: number; output: number; total: number } | null = null
  const toolStates = new Map<string, string>()

  const visible = () => {
    const state = useAssistantStore.getState()

    return (
      ownsView() &&
      state.activeConversationId === conversationId &&
      (!state.abortController || state.abortController === controller)
    )
  }

  const result = await runAssistantReply(
    {
      conversationId,
      ownerId,
      messageId: assistantMessageId,
      replyTo: execution.submissionId,
      signal: controller.signal,
      targetResumeId,
      thinking,
      frozenSources,
      references,
    },
    {
      currentOwner: ownsView,
      onGenerating() {
        if (ownsCurrentRun(conversationId))
          useAssistantStore.setState({ runPhase: 'generating' })
      },
      onSaving() {
        if (ownsCurrentRun(conversationId))
          useAssistantStore.setState({ runPhase: 'saving' })
      },
      onLinked() {
        if (ownsCurrentRun(conversationId))
          useAssistantStore.setState((state) => ({
            sourceScopeRevision: state.sourceScopeRevision + 1,
          }))
      },
      onCompaction(event) {
        recordAssistantRunCompaction(event)

        if (ownsCurrentRun(conversationId))
          useAssistantStore.setState({
            runPhase: event.phase === 'start' ? 'compacting' : 'generating',
          })
      },
      onParts(parts) {
        for (const part of parts) {
          if (
            part.type !== 'tool-call' ||
            toolStates.get(part.toolCallId) === part.state
          )
            continue

          toolStates.set(part.toolCallId, part.state)

          recordAssistantRunToolResult({
            toolName: part.toolName,
            state: part.state,
            toolCallId: part.toolCallId,
          })
        }

        draft = parts

        if (rafId != null) return

        rafId = requestAnimationFrame(() => {
          rafId = null

          if (useAssistantStore.getState().abortController === controller)
            useAssistantStore.getState().setStreamingParts([...draft])
        })
      },
      onUsage(usage) {
        finalUsage = usage

        if (useAssistantStore.getState().abortController === controller)
          useAssistantStore.getState().setStreamingUsage(usage)
      },
    },
  )

  if (rafId !== null) cancelAnimationFrame(rafId)

  const pending = result.kind === 'complete' ? undefined : result.pending

  if (result.kind !== 'complete' && result.pending)
    keepUnsavedReply(result.pending, result.error, recoveryEpoch)

  const message = result.saved ?? pending
  const current = useAssistantStore.getState()
  const append = message && visible() ? message : undefined

  if (append && finalUsage && result.kind === 'complete')
    current.setUsageForMessage(append.id, finalUsage)
  if (current.abortController === controller) {
    // 原子关闭流并放入最终消息，避免同一回复短暂出现两个气泡。
    useAssistantStore.setState((state) => ({
      ...(append ? { messages: [...state.messages, append] } : {}),
      streaming: false,
      streamingText: '',
      streamingParts: [],
      streamingUsage: null,
      abortController: null,
    }))
  } else if (append) current.appendMessage(append)

  finishConversationRun()

  if (!ownsView()) return result.kind
  if (result.kind !== 'complete') {
    const { error } = result

    if (error instanceof QuotaExceededError) {
      openUpgradeDialog({
        reason: 'quota_exceeded',
        resetAt: error.resetAt ?? null,
      })

      refetchAiQuota()
    } else if ((error as Error)?.name !== 'AbortError' && !pending)
      toast.error('回复失败', { description: getErrorMessage(error) })

    return result.kind
  }

  refetchAiQuota()

  try {
    const title = isNewConversation
      ? (trimmed || references.map(referenceLabel).join('、')).slice(
          0,
          CONVERSATION_TITLE_MAX_LEN,
        )
      : undefined

    const updated = await refreshConversation(
      conversationId,
      assistantMessageId,
      title,
    )

    if (ownsView())
      useAssistantStore.getState().upsertConversation(updated, 'metadata')
  } catch (error) {
    if (ownsView())
      toast.error('回复已保存，对话列表更新失败', {
        description: getErrorMessage(error),
      })
  }

  return 'complete'
}
