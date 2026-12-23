import type {
  ExperienceSourceRelation,
  ExperienceSourceMetadata,
} from '@/modules/experience/contracts/types'
import type { AiUserReference } from '../contracts/types'

export function freezeSourceScope(
  sources: ExperienceSourceRelation[],
  references: AiUserReference[],
): ExperienceSourceRelation[] {
  const selected = references.flatMap((reference) => {
    if (reference.type !== 'reference' || reference.kind !== 'experience')
      return []

    const source = sources.find((source) => source.sourceId === reference.id)

    return [
      {
        sourceId: reference.id,
        versionId: reference.versionId,
        currentVersionId: source?.currentVersionId ?? reference.versionId,
        name: reference.label,
        updatedAt: source?.updatedAt ?? '',
        ...(source?.versionId === reference.versionId &&
        source.expectedRelationVersionId !== undefined
          ? { expectedRelationVersionId: source.expectedRelationVersionId }
          : {}),
      },
    ]
  })

  return structuredClone([
    ...new Map(
      (selected.length ? selected : sources).map((source) => [
        source.sourceId,
        source,
      ]),
    ).values(),
  ])
}

export function selectedSourceVersions(references: AiUserReference[]) {
  return new Map(
    references
      .filter(
        (reference) =>
          reference.type === 'reference' && reference.kind === 'experience',
      )
      .map((reference) => [reference.id, reference.versionId]),
  )
}

export function requireSelectedSources(
  selected: ReadonlyMap<string, string>,
  available: ReadonlyMap<string, ExperienceSourceMetadata>,
  conversationId: string,
) {
  const ids = [...selected.keys()]

  if (
    ids.some((id) => {
      const owner = available.get(id)?.conversationId

      return owner && owner !== conversationId
    })
  )
    throw new Error('附件属于其他对话，请移除后在当前对话重新上传。')
  if (ids.some((id) => available.get(id)?.status !== 'ready'))
    throw new Error('选用的资料已不可用，请重新选择。')
}
