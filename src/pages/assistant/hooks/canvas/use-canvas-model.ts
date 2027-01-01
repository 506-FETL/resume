import { useConversationMessages } from '../conversation/conversation-reads'
import type { CanvasModel } from '../../types'
import { useLayoutEffect, useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import useAssistantStore from '@/modules/assistant/store'
import { buildCanvasModel, deriveCanvasChanges } from '../../utils/canvas-model'

export function useCanvasModel(): CanvasModel {
  const hasJob = useAssistantStore((s) =>
    s.composerReferences.some(
      (ref) => ref.type === 'reference' && ref.kind === 'job',
    ),
  )

  const active = useAssistantStore((s) => s.canvasActiveTab)
  const ready = useAssistantStore((s) => s.pendingConversationId === null)
  const messages = useConversationMessages().data?.messages

  const streamingTools = useAssistantStore(
    useShallow((s) =>
      s.streamingParts.filter((part) => part.type === 'tool-call'),
    ),
  )

  // 按「当前画布正在预览的简历」隔离变更记录 / 标签：预览简历切换时模型同步收敛。
  const previewResumeId = useAssistantStore((s) => s.previewResumeId)

  const history = useMemo(
    () =>
      deriveCanvasChanges(messages?.flatMap((message) => message.parts) ?? []),
    [messages],
  )

  const changes = useMemo(
    () =>
      streamingTools.length
        ? [...history, ...deriveCanvasChanges(streamingTools)]
        : history,
    [history, streamingTools],
  )

  const model = useMemo(() => {
    const current = buildCanvasModel(changes, previewResumeId)

    const quoted = messages?.some((message) =>
      message.parts.some(
        (part) => part.type === 'reference' && part.kind === 'job',
      ),
    )

    return hasJob || quoted ? { ...current, touchedBoard: true } : current
  }, [changes, previewResumeId, hasJob, messages])

  useLayoutEffect(() => {
    if (!ready) return
    if (
      (active === 'board' && !model.touchedBoard) ||
      (active === 'version' && !model.touchedVersion) ||
      (active === 'changes' && !model.hasWrites)
    ) {
      // 只回退当前视图，保留用户固定的首选页签。
      useAssistantStore.setState({ canvasActiveTab: 'resume' })
    }
  }, [active, model, ready])

  return model
}
