import type { ExperienceSourceRelation } from '@/modules/experience/contracts/types'
import type { AiUserReference } from '@/modules/assistant/contracts/types'
import { readSourceCatalogPage } from '@/composition/experience/catalog'
import { getExperienceRelations } from '@/composition/experience/relations'
import { useExperienceSourcesStore } from '@/flows/experience/sources'
import useUserStore from '@/store/user'
import { restoreFileVersions } from './follow-up-sources'
import type { AiMessage } from '@/modules/assistant/contracts/types'

type SourceScopeTarget = {
  ownerId: string
  conversationId: string | null
  resumeId: string | null
  scopeRevision: number
}

const scopes = new Map<string, ExperienceSourceRelation[]>()
const pending = new Map<string, Promise<ExperienceSourceRelation[]>>()

export function sourceScopeKey(target: SourceScopeTarget, explicit = false) {
  const { generation, revision } = useExperienceSourcesStore.getState()

  return JSON.stringify([target, generation, revision, explicit])
}

export function peekSourceScope(target: SourceScopeTarget, explicit = false) {
  return scopes.get(sourceScopeKey(target, explicit))
}

export function resolveSubmissionScope(
  target: SourceScopeTarget,
  references: AiUserReference[],
  library: ExperienceSourceRelation[] | null,
  history: AiMessage[],
) {
  const explicit = freezeSourceScope([], references)

  if (explicit.length) {
    const links = target.conversationId ? peekSourceScope(target, true) : []

    if (!links) return

    const versions = new Map(
      links.map((link) => [link.sourceId, link.versionId]),
    )

    return explicit.map((item) => ({
      ...item,
      expectedRelationVersionId: versions.get(item.sourceId) ?? null,
    }))
  }

  const catalog = library ?? peekSourceScope(target)

  return catalog
    ? restoreFileVersions(
        catalog,
        history,
        target.ownerId,
        target.conversationId,
      )
    : undefined
}

export function loadSourceScope(
  target: SourceScopeTarget,
  explicit = false,
): Promise<ExperienceSourceRelation[]> {
  const key = sourceScopeKey(target, explicit)
  const cached = scopes.get(key)

  if (cached) return Promise.resolve(cached)

  const pendingKey = `scope:${key}`
  const current = pending.get(pendingKey)

  if (current) return current

  const load = explicit
    ? target.conversationId
      ? getExperienceRelations({
          target: 'conversation',
          targetId: target.conversationId,
        })
      : Promise.resolve([])
    : Promise.all([
        loadLibraryScope(target),
        target.conversationId
          ? loadSourceCatalog(target.ownerId, target.conversationId)
          : Promise.resolve([]),
      ]).then(([library, conversation]) => [...library, ...conversation])

  const request = load
    .then((sources) => {
      if (
        sourceScopeKey(target, explicit) !== key ||
        useUserStore.getState().currentUser?.id !== target.ownerId
      )
        throw new Error('资料已变化，请重新读取。')

      scopes.set(key, sources)

      return sources
    })
    .finally(() => {
      if (pending.get(pendingKey) === request) pending.delete(pendingKey)
    })

  pending.set(pendingKey, request)

  return request
}

export function loadLibraryScope(
  target?: SourceScopeTarget,
): Promise<ExperienceSourceRelation[]> {
  const ownerId =
    target?.ownerId ?? useUserStore.getState().currentUser?.id ?? ''

  return loadSourceCatalog(ownerId, null)
}

function loadSourceCatalog(
  ownerId: string,
  conversationId: string | null,
): Promise<ExperienceSourceRelation[]> {
  const target = { ownerId, conversationId, resumeId: null, scopeRevision: 0 }
  const key = `catalog:${sourceScopeKey(target)}`
  const cached = scopes.get(key)

  if (cached) return Promise.resolve(cached)

  const current = pending.get(key)

  if (current) return current

  const request = (async () => {
    const sources: ExperienceSourceRelation[] = []
    let after: string | undefined

    while (true) {
      const page = await readSourceCatalogPage(ownerId, conversationId, after)

      if (
        useUserStore.getState().currentUser?.id !== ownerId ||
        `catalog:${sourceScopeKey(target)}` !== key
      )
        throw new Error('资料已变化，请重新读取。')

      sources.push(...page.sources)

      if (page.next === undefined) break

      after = page.next
    }

    scopes.set(key, sources)

    return sources
  })().finally(() => {
    if (pending.get(key) === request) pending.delete(key)
  })

  pending.set(key, request)

  return request
}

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

useExperienceSourcesStore.subscribe((state, previous) => {
  if (
    state.generation !== previous.generation ||
    state.revision !== previous.revision
  ) {
    scopes.clear()
    pending.clear()
  }
})
