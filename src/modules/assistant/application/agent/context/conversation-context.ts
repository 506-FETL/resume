import type {
  ContextCheckpoint,
  ListMessagesResult,
  MessagePageOptions,
} from '@/modules/assistant/contracts/history'
import type { AiMessage } from '@/modules/assistant/contracts/types'
import type { ContextOptions } from './context-events'
import type { ExperienceSourceRelation } from '@/modules/experience/contracts/types'
import {
  CONTEXT_BUDGET,
  contextFitsRequest,
  contextNeedsCompaction,
  estimateContextTokens,
} from './context-budget'
import {
  summarizeContext,
  summaryFitsRequest,
  type RequestSummary,
} from './compact-context'
import { toModelMessages } from '../messages/to-model-messages'

interface ContextReader {
  now(): number
  resolveActiveResumeId: () => string | null
  isOfflineResumeId: (id: string) => boolean
  getExperienceRelations: (options: {
    target: 'conversation' | 'resume'
    targetId: string
    signal: AbortSignal
  }) => Promise<ExperienceSourceRelation[]>
  listMessages: (
    id: string,
    options: MessagePageOptions & { limit: number; signal: AbortSignal },
  ) => Promise<ListMessagesResult>
  readContextCheckpoint: (
    id: string,
    signal: AbortSignal,
  ) => Promise<ContextCheckpoint | null>
  saveContextCheckpoint: (
    id: string,
    input: { expected: string | null; extend: boolean; messages: AiMessage[] },
    summary: string,
    fingerprint: string,
    tokens: number,
    signal: AbortSignal,
  ) => Promise<string>
  request: RequestSummary
}

export function createConversationReader({
  now,
  resolveActiveResumeId,
  isOfflineResumeId,
  getExperienceRelations,
  listMessages,
  readContextCheckpoint,
  saveContextCheckpoint,
  request,
}: ContextReader) {
  async function readConversationSources(
    conversationId: string,
    signal: AbortSignal,
    options: { resumeId?: string | null } = {},
  ): Promise<ExperienceSourceRelation[]> {
    const resumeId =
      options.resumeId === undefined
        ? resolveActiveResumeId()
        : options.resumeId

    const [conversation, resume] = await Promise.all([
      getExperienceRelations({
        target: 'conversation',
        targetId: conversationId,
        signal,
      }),
      resumeId && !isOfflineResumeId(resumeId)
        ? getExperienceRelations({
            target: 'resume',
            targetId: resumeId,
            signal,
          })
        : Promise.resolve([]),
    ])

    return [
      ...new Map(
        [...resume, ...conversation].map((reference) => [
          reference.sourceId,
          reference,
        ]),
      ).values(),
    ]
  }

  async function prepareConversationContext(
    conversationId: string,
    signal: AbortSignal,
    options: ContextOptions & {
      resumeId?: string | null
      sources?: ExperienceSourceRelation[]
      before?: AiMessage
      forceCompaction?: boolean
    } = {},
  ) {
    const targetResumeId =
      options.resumeId === undefined
        ? resolveActiveResumeId()
        : options.resumeId

    const [checkpoint, sources] = await Promise.all([
      options.before ? null : readContextCheckpoint(conversationId, signal),
      options.sources ??
        readConversationSources(conversationId, signal, options),
    ])

    const sourceVersions = sources.map((reference) => ({
      id: reference.sourceId,
      versionId: reference.versionId,
      currentVersionId: reference.currentVersionId,
      updatedAt: reference.updatedAt,
    }))

    const fingerprint = JSON.stringify({
      sourceProjectionVersion: 5,
      resumeId: targetResumeId,
      sources: sourceVersions.sort((a, b) => a.id.localeCompare(b.id)),
    })

    const reusable =
      checkpoint?.source_fingerprint === fingerprint ? checkpoint : null

    const after = reusable
      ? {
          id: reusable.boundary_message_id,
          createdAt: reusable.boundary_created_at,
        }
      : undefined

    let messages: AiMessage[] = []
    let before = options.before

    while (true) {
      signal.throwIfAborted()

      const page = await listMessages(conversationId, {
        limit: 100,
        before,
        after,
        signal,
      })

      messages = [...page.messages, ...messages]

      if (!page.hasMore) break

      before = page.messages[0]
    }

    let expectedCheckpoint = checkpoint?.updated_at ?? null
    let extend = Boolean(reusable)
    let summary = reusable?.summary
    let compactionFailed = false
    let compactedMessageCount = 0

    while (
      options.forceCompaction ||
      contextNeedsCompaction(
        toModelMessages(messages, undefined, summary, sources, targetResumeId),
      )
    ) {
      const boundaries = messages.flatMap((message, index) =>
        message.role === 'user' ? [index] : [],
      )

      const keepFrom =
        boundaries[
          Math.max(
            options.forceCompaction ? 0 : 1,
            boundaries.length - CONTEXT_BUDGET.recentTurns,
          )
        ]

      if (!keepFrom) {
        if (
          contextFitsRequest(
            toModelMessages(
              messages,
              undefined,
              summary,
              sources,
              targetResumeId,
            ),
          )
        )
          break

        throw new Error(
          '这一轮材料超出可处理范围，请缩短正文或改为引用职业档案。原消息已保存。',
        )
      }

      let end = keepFrom

      // 每次摘要请求也遵守入口限制，且边界只能落在完整用户轮次之间。
      for (const boundary of boundaries.filter(
        (index) => index > 0 && index <= keepFrom,
      )) {
        const candidate = toModelMessages(
          messages.slice(0, boundary),
          undefined,
          undefined,
          sources,
          targetResumeId,
        ).filter((message) => message.role !== 'system')

        if (
          contextNeedsCompaction(candidate) ||
          !summaryFitsRequest(candidate, summary)
        ) {
          const previous = boundaries
            .filter((index) => index > 0 && index < boundary)
            .at(-1)

          end = previous ?? boundary
          break
        }
      }

      const earlier = messages.slice(0, end)

      const material = toModelMessages(
        earlier,
        undefined,
        undefined,
        sources,
        targetResumeId,
      ).filter((message) => message.role !== 'system')

      if (
        new TextEncoder().encode(JSON.stringify(material)).byteLength > 800_000
      )
        throw new Error(
          '历史中有一轮材料过长，无法完整整理。请新建对话并引用资料，原记录仍保留。',
        )

      const boundary = earlier[earlier.length - 1]
      const started = now()

      const detail = {
        scope: 'history' as const,
        messageCount: earlier.length,
        boundaryMessageId: boundary.id,
        estimatedTokens: estimateContextTokens(material),
      }

      options.onCompaction?.({ ...detail, phase: 'start' })

      try {
        summary = await summarizeContext(request, material, summary, signal)
      } catch (error) {
        const fallback =
          !options.forceCompaction &&
          !signal.aborted &&
          contextFitsRequest(
            toModelMessages(
              messages,
              undefined,
              summary,
              sources,
              targetResumeId,
            ),
          )

        options.onCompaction?.({
          ...detail,
          phase: 'failed',
          durationMs: now() - started,
          fallback,
        })

        if (fallback) {
          compactionFailed = true
          break
        }

        throw error
      }

      if (!options.before) {
        expectedCheckpoint = await saveContextCheckpoint(
          conversationId,
          { expected: expectedCheckpoint, extend, messages: earlier },
          summary,
          fingerprint,
          estimateContextTokens(material),
          signal,
        )

        extend = true
      }

      messages = messages.slice(end)
      compactedMessageCount += earlier.length

      options.onCompaction?.({
        ...detail,
        phase: 'complete',
        durationMs: now() - started,
      })
    }

    return {
      messages,
      summary,
      sources,
      compactionFailed,
      compactedMessageCount,
      estimatedTokens: estimateContextTokens(
        toModelMessages(messages, undefined, summary, sources, targetResumeId),
      ),
    }
  }

  return { readConversationSources, prepareConversationContext }
}
