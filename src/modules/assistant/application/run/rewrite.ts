import type {
  AiMessage,
  AiMessagePart,
  AiUserReference,
} from '../../contracts/types'
import type {
  MessageBranch,
  ListMessagesResult,
  MessagePageOptions,
} from '../../contracts/history'
import {
  captureMessageBranch,
  requireUnchangedBranch,
  messageText,
} from '../../domain/message-branch'
import { prepareQuestion, type AssistantSendTurn } from './question'
import { getUserReferences } from '../references'

export interface HistoryRewrite {
  boundary: AiMessage
  expected: MessageBranch
}

interface RewriteInput {
  rewrite: HistoryRewrite
  turn: AssistantSendTurn
  messages: AiMessage[]
  hasMore: boolean
  ownerId: string
  conversationId: string
  targetResumeId: string | null
  submissionId: string
  signal: AbortSignal
  current: () => boolean
}

interface RewritePorts {
  read(
    conversationId: string,
    options: MessagePageOptions,
  ): Promise<ListMessagesResult>
  checkSources(
    references: AiUserReference[],
    conversationId: string,
    signal: AbortSignal,
  ): Promise<void>
  replace(
    conversationId: string,
    message: {
      id: string
      role: 'user'
      parts: AiMessagePart[]
      branch: MessageBranch
    },
    current: (owner: string) => boolean,
  ): Promise<AiMessage>
}

export async function rewriteHistory(input: RewriteInput, ports: RewritePorts) {
  const { rewrite, conversationId, signal, current, messages } = input
  const { boundary, expected } = rewrite
  const missingQuestion = boundary.role === 'assistant'

  let branch = requireUnchangedBranch(
    messages,
    missingQuestion ? (messages[0] ?? boundary) : boundary,
    expected,
  )

  let { hasMore, turn } = input

  // 只补读紧邻的原提问。不能把刚补齐的其他回答算作已确认的删除范围。
  if (missingQuestion) {
    const page = await ports.read(conversationId, {
      before: messages[0],
      limit: 1,
      signal,
    })

    if (!current()) return null

    const user = page.messages[0]

    if (
      !user ||
      user.role !== 'user' ||
      (boundary.replyTo && boundary.replyTo !== user.id)
    )
      throw new Error('请先加载更早的对话并核对原提问。')

    hasMore = page.hasMore
    branch = [...captureMessageBranch([user], user), ...branch]

    turn = prepareQuestion(
      messageText(user).trim(),
      getUserReferences(user.parts),
      user.parts.find((part) => part.type === 'source-scope')?.sources ?? [],
      input.targetResumeId,
    )
  }

  if (!turn.trimmed && !turn.references.length)
    throw new Error('用户消息为空，无法重新生成')

  // 在替换旧分支前核实显式引用。只有替换成功，后续回复才会实际建立关联。
  await ports.checkSources(turn.references, conversationId, signal)

  if (!current()) return null

  const saved = await ports.replace(
    conversationId,
    { id: input.submissionId, role: 'user', parts: turn.userParts, branch },
    (owner) => owner === input.ownerId && current(),
  )

  const kept = missingQuestion
    ? []
    : messages.slice(
        0,
        messages.findIndex((message) => message.id === boundary.id),
      )

  return {
    messages: [...kept, saved],
    hasMore,
    turn,
  }
}
