import type { AiMessage } from '../contracts/types'
import { MessageBranchConflict, type MessageBranch } from '../contracts/history'

// 编辑开始时冻结所见范围，不保留旧消息正文，也不把补加载的更早历史当成冲突。
export function captureMessageBranch(
  messages: readonly AiMessage[],
  boundary: AiMessage,
): MessageBranch {
  const start = messages.findIndex((row) => row.id === boundary.id)

  if (start < 0 || messages[start].revision !== boundary.revision)
    throw new MessageBranchConflict()

  return messages
    .slice(start)
    .map(({ id, revision, conversationId, userId }) => {
      if (
        conversationId !== boundary.conversationId ||
        userId !== boundary.userId ||
        revision === undefined ||
        !Number.isSafeInteger(revision) ||
        revision < 0
      )
        throw new MessageBranchConflict()

      return { id, revision }
    })
}

export function requireUnchangedBranch(
  messages: readonly AiMessage[],
  boundary: AiMessage,
  expected: MessageBranch,
) {
  const branch = captureMessageBranch(messages, boundary)

  if (
    expected.length !== branch.length ||
    expected.some(
      (item, i) =>
        item.id !== branch[i].id || item.revision !== branch[i].revision,
    )
  )
    throw new MessageBranchConflict()

  return branch
}

export function messageText(message: AiMessage): string {
  return message.parts
    .filter((part) => part.type === 'text')
    .map((part) => part.text)
    .join('\n')
}
