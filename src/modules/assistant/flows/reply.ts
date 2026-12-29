import type {
  AiMessage,
  AiMessagePart,
  AiUserReference,
} from '@/modules/assistant/contracts/types'
import type { ExperienceSourceRelation } from '@/modules/experience/contracts/types'
import type { AgentRunOptions } from '@/modules/assistant/application/agent/agent-loop/types'
import { MessageBranchConflict } from '@/modules/assistant/contracts/history'
import { createCitationEvidenceRetainer } from '@/modules/assistant/application/agent/evidence/retain-citation-evidence'
import {
  completeAssistantReply,
  persistAssistantReply,
} from '@/modules/assistant/application/run/reply'
import {
  insertMessage,
  updateConversation,
} from '@/modules/assistant/application/conversations-service'
import { assistantCitations } from './citations'
import { prepareConversationContext } from './conversation'
import { prepareRunSources } from './run-sources'
import { buildUserContext } from './user-context'

function writeReply(message: AiMessage, currentOwner: () => boolean) {
  return insertMessage(
    message.conversationId,
    {
      id: message.id,
      role: 'assistant',
      replyTo: message.replyTo,
      parts: message.parts,
    },
    (owner) => owner === message.userId && currentOwner(),
  )
}

export function recoverAssistantReply(
  message: AiMessage,
  currentOwner: () => boolean,
) {
  return persistAssistantReply(message, (pending) =>
    writeReply(pending, currentOwner),
  )
}

export function refreshConversation(
  id: string,
  replyId: string,
  title?: string,
) {
  return updateConversation(id, { kind: 'finish', replyId, title })
}

interface ReplyRequest {
  ownerId: string
  conversationId: string
  messageId: string
  replyTo: string
  targetResumeId: string | null
  thinking: boolean
  signal: AbortSignal
  frozenSources: ExperienceSourceRelation[]
  references: AiUserReference[]
}

interface ReplyEvents extends NonNullable<AgentRunOptions['callbacks']> {
  currentOwner(): boolean
  onLinked(): void
  onGenerating(): void
  onSaving(): void
}

export function runAssistantReply(request: ReplyRequest, events: ReplyEvents) {
  const {
    conversationId,
    ownerId,
    targetResumeId,
    thinking,
    signal,
    frozenSources,
    references,
  } = request

  return completeAssistantReply(request, {
    currentOwner: events.currentOwner,
    now: () => new Date().toISOString(),
    save(message) {
      events.onSaving()

      return writeReply(message, events.currentOwner)
    },
    async generate(report) {
      const [{ runAgent }, context, prepared] = await Promise.all([
        import('@/modules/assistant/flows/tools/register'),
        buildUserContext(targetResumeId),
        prepareRunSources(
          frozenSources,
          references,
          conversationId,
          signal,
          events.onLinked,
        ).then((sources) =>
          prepareConversationContext(conversationId, signal, {
            resumeId: targetResumeId,
            sources,
            onCompaction: events.onCompaction,
          }),
        ),
      ])

      signal.throwIfAborted()

      const last = prepared.messages.at(-1)

      if (last?.id !== request.replyTo || last.role !== 'user')
        throw new MessageBranchConflict()

      events.onGenerating()

      const retain = createCitationEvidenceRetainer(
        prepared.messages,
        prepared.sources,
        assistantCitations().parse,
      )

      let draft: AiMessagePart[] = []

      const publish = (parts: AiMessagePart[]) => {
        draft = parts
        report(parts)
        events.onParts?.(parts)
      }

      const generated = await runAgent({
        history: prepared.messages,
        summary: prepared.summary,
        skipCompaction: prepared.compactionFailed,
        sources: prepared.sources,
        conversationId,
        signal,
        thinking,
        context,
        target: { resumeId: targetResumeId, conversationId, ownerId },
        callbacks: {
          onCompaction: events.onCompaction,
          onUsage: events.onUsage,
          onParts: (parts) => publish(retain(parts)),
          onContextUsage: (usage) =>
            publish([
              ...draft.filter((part) => part.type !== 'context-usage'),
              usage,
            ]),
        },
      })

      return retain(generated)
    },
  })
}
