import type { AiMessage, AiMessagePart } from '../../contracts/types'
import { getErrorMessage } from '@/utils/error'

interface ReplyTarget {
  ownerId: string
  conversationId: string
  messageId: string
  replyTo: string
  signal: AbortSignal
}

interface ReplyPorts {
  generate(report: (parts: AiMessagePart[]) => void): Promise<AiMessagePart[]>
  save(message: AiMessage): Promise<AiMessage>
  now(): string
  currentOwner(): boolean
}

type ReplyOutcome =
  | { kind: 'complete'; saved: AiMessage }
  | {
      kind: 'paused' | 'interrupted'
      saved?: AiMessage
      pending?: AiMessage
      error: unknown
    }

function interruptedParts(
  draft: AiMessagePart[],
  aborted: boolean,
  error: unknown,
): AiMessagePart[] {
  const parts = draft.map((part): AiMessagePart => {
    if (
      part.type === 'tool-call' &&
      (part.state === 'call' || part.state === 'awaiting-confirm')
    )
      return {
        ...part,
        state: 'cancelled',
        result: { cancelled: true, message: '本轮已停止，工具未完成。' },
      }
    if (part.type === 'skill-activity' && part.state === 'loading')
      return { ...part, state: 'error', error: '加载已停止' }

    return part
  })

  parts.push({
    type: 'text',
    text: aborted
      ? '已停止本次回复，以上为已完成的进展。'
      : `本次回复未完成：${getErrorMessage(error)}`,
  })

  return parts
}

// 首次保存与恢复均核对原消息，切换会话不会把回执归入另一个目标。
export async function persistAssistantReply(
  message: AiMessage,
  save: ReplyPorts['save'],
) {
  const saved = await save(message)

  if (
    saved.id !== message.id ||
    saved.conversationId !== message.conversationId ||
    saved.userId !== message.userId ||
    saved.replyTo !== message.replyTo ||
    saved.role !== 'assistant'
  )
    throw new Error('回复保存回执与本次对话不匹配')

  return saved
}

export async function completeAssistantReply(
  { ownerId, conversationId, messageId, replyTo, signal }: ReplyTarget,
  ports: ReplyPorts,
): Promise<ReplyOutcome> {
  let draft: AiMessagePart[] = []
  let parts: AiMessagePart[]
  let stopped: Extract<ReplyOutcome, { error: unknown }> | undefined

  try {
    signal.throwIfAborted()

    draft = await ports.generate((snapshot) => {
      draft = snapshot
    })

    signal.throwIfAborted()
    parts = draft
  } catch (error) {
    stopped = { kind: signal.aborted ? 'interrupted' : 'paused', error }

    if (!draft.length) return stopped

    parts = interruptedParts(draft, signal.aborted, error)
  }

  const pending: AiMessage = {
    id: messageId,
    replyTo,
    userId: ownerId,
    conversationId,
    role: 'assistant',
    parts,
    createdAt: ports.now(),
  }

  // 切号后只保留原账户的恢复记录，不以新登录身份继续落库。
  if (!ports.currentOwner())
    return {
      kind: 'paused',
      pending,
      error: new DOMException('账号已切换', 'AbortError'),
    }

  try {
    const saved = await persistAssistantReply(pending, ports.save)

    return stopped ? { ...stopped, saved } : { kind: 'complete', saved }
  } catch (error) {
    // 丢回执时冻结已发送的最终载荷，不再写入第二份「中断」消息。
    return { kind: 'paused', pending, error }
  }
}
