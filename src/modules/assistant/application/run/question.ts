import type { ExperienceSourceRelation } from '@/modules/experience/contracts/types'
import type { AiMessagePart, AiUserReference } from '../../contracts/types'
import { freezeSourceScope } from '../../domain/source-scope'
import { createUserParts } from '../references'

export function prepareQuestion(
  trimmed: string,
  references: AiUserReference[],
  sources: ExperienceSourceRelation[],
  targetResumeId: string | null,
  proposalId?: string,
) {
  const frozenSources = freezeSourceScope(sources, references)

  // 原关联版本只随待发队列保存。历史消息只记录本次实际选用的资料。
  const userParts: AiMessagePart[] = [
    ...createUserParts(trimmed, references),
    {
      type: 'source-scope',
      sources: frozenSources.map(
        ({ expectedRelationVersionId: _, ...source }) => source,
      ),
      targetResumeId,
    },
  ]

  if (proposalId)
    userParts.push({ type: 'revision', proposalId, feedback: trimmed })

  return { trimmed, references, frozenSources, userParts }
}

export type AssistantSendTurn = ReturnType<typeof prepareQuestion>
