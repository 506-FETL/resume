import type { AssistantSendTurn } from '@/modules/assistant/application/run/question'
import useUserStore from '@/modules/identity/store'
import type { AiMessagePart } from '@/modules/assistant/contracts/types'
import { toast } from 'sonner'
import type { AssistantRun } from '@/modules/assistant/flows/tools/assistant-run'
import { runAssistantReply } from '@/modules/assistant/flows/reply'
import { QuotaExceededError } from '@/modules/model/contracts/quota'
import { refetchAiQuota } from '@/modules/model/store/ai-quota'
import { openUpgradeDialog } from '@/modules/model/store/upgrade-dialog'
import { getErrorMessage } from '@/utils/error'
import useAssistantStore from '@/modules/assistant/store'

export async function streamAssistantResponse(
  execution: AssistantRun,
  turn: AssistantSendTurn,
  thinking: boolean,
) {
  const { references, frozenSources } = turn
  const conversationId = execution.conversationId!
  const { controller, ownerId, targetResumeId } = execution

  let draft: AiMessagePart[] = []
  let rafId: number | null = null
  let finalUsage: { input: number; output: number; total: number } | null = null

  const current = () =>
    useAssistantStore.getState().abortController === controller

  const result = await runAssistantReply(
    {
      conversationId,
      ownerId,
      messageId: crypto.randomUUID(),
      replyTo: execution.submissionId,
      signal: controller.signal,
      targetResumeId,
      thinking,
      frozenSources,
      references,
    },
    {
      currentOwner: () => useUserStore.getState().currentUser?.id === ownerId,
      onGenerating() {
        if (current()) useAssistantStore.setState({ runPhase: 'generating' })
      },
      onSaving() {
        if (current()) useAssistantStore.setState({ runPhase: 'saving' })
      },
      onCompaction(event) {
        if (current())
          useAssistantStore.setState({
            runPhase: event.phase === 'start' ? 'compacting' : 'generating',
          })
      },
      onParts(parts) {
        draft = parts

        if (rafId != null) return

        rafId = requestAnimationFrame(() => {
          rafId = null

          if (current())
            useAssistantStore.getState().setStreamingParts([...draft])
        })
      },
      onUsage(usage) {
        finalUsage = usage

        if (current()) useAssistantStore.getState().setStreamingUsage(usage)
      },
    },
  )

  if (rafId !== null) cancelAnimationFrame(rafId)

  if (!current()) return

  const state = useAssistantStore.getState()
  const unsaved = result.kind === 'complete' ? undefined : result.pending
  const message = result.saved ?? unsaved

  if (message && finalUsage) state.setUsageForMessage(message.id, finalUsage)

  useAssistantStore.setState((s) => ({
    messages: message ? [...s.messages, message] : s.messages,
    streaming: false,
    streamingParts: [],
    streamingUsage: null,
    ...(result.kind === 'paused' ? { queuePaused: true } : {}),
  }))

  refetchAiQuota()

  if (result.kind === 'complete') return

  const { error } = result

  if (error instanceof QuotaExceededError) {
    openUpgradeDialog({
      reason: 'quota_exceeded',
      resetAt: error.resetAt ?? null,
    })
  } else if (unsaved) toast.error('回复未确认保存，请先复制需要保留的内容。')
  else if (!controller.signal.aborted)
    toast.error('回复失败', { description: getErrorMessage(error) })
}
