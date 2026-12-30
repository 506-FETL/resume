import type {
  AiMessage,
  AiMessagePart,
  AiUserReference,
} from '../../contracts/types'
import type {
  ListMessagesResult,
  MessagePageOptions,
} from '../../contracts/history'
import { messageText } from '../../domain/message-branch'
import { prepareQuestion, type AssistantSendTurn } from './question'
import { getUserReferences } from '../references'

export interface HistoryRewrite {
  boundary: AiMessage
  expectedLast: string
}

interface RewriteInput {
  rewrite: HistoryRewrite
  turn: AssistantSendTurn
  messages: AiMessage[]
  hasMore: boolean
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
      replaceFrom: string
      expectedLast: string
    },
  ): Promise<AiMessage>
}

export async function rewriteHistory(input: RewriteInput, ports: RewritePorts) {
  const { rewrite, conversationId, signal, current, messages } = input
  const { boundary, expectedLast } = rewrite
  const missingQuestion = boundary.role === 'assistant'
  let replaceFrom = boundary.id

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
    replaceFrom = user.id

    turn = prepareQuestion(
      messageText(user).trim(),
      getUserReferences(user.parts),
      user.parts.find((part) => part.type === 'source-scope')?.sources ?? [],
      input.targetResumeId,
    )
  }

  if (!turn.trimmed && !turn.references.length)
    throw new Error('用户消息为空，无法重新生成')

  // 替换会删除后续消息，先确认模型能读取本次选择的文件。
  await ports.checkSources(turn.references, conversationId, signal)

  if (!current()) return null

  // 未确认保存的回答只在页面展示，不能作为数据库的末条消息。
  const last = messages.at(-1)

  const saved = await ports.replace(conversationId, {
    id: input.submissionId,
    role: 'user',
    parts: turn.userParts,
    replaceFrom,
    expectedLast:
      last?.id === expectedLast &&
      last.role === 'assistant' &&
      last.revision === undefined &&
      last.replyTo
        ? last.replyTo
        : expectedLast,
  })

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
