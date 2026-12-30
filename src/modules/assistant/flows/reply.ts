import type {
  AiMessagePart,
  AiUserReference,
} from '@/modules/assistant/contracts/types'
import type { ExperienceSourceRelation } from '@/modules/experience/contracts/types'
import type { AgentRunOptions } from '@/modules/assistant/application/agent/agent-loop/types'
import { MessageBranchConflict } from '@/modules/assistant/contracts/history'
import { createCitationEvidenceRetainer } from '@/modules/assistant/application/agent/evidence/retain-citation-evidence'
import { completeAssistantReply } from '@/modules/assistant/application/run/reply'
import { insertMessage } from '@/modules/assistant/application/conversations-service'
import { assistantCitations } from './citations'
import { prepareConversationContext } from './conversation'
import { prepareRunSources } from './run-sources'
import { buildUserContext } from './user-context'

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
    async save(message) {
      events.onSaving()

      const saved = await insertMessage(conversationId, {
        id: message.id,
        role: 'assistant',
        replyTo: request.replyTo,
        parts: message.parts,
      })

      return saved.message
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
