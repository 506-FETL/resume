import { queryOptions } from '@tanstack/react-query'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import type {
  AiMessage,
  AiUserReference,
} from '@/modules/assistant/contracts/types'
import { freezeSourceScope } from '@/modules/assistant/domain/source-scope'
import { readSourceCatalogPage } from '@/modules/experience/adapters/remote/source-catalog'
import { getExperienceRelations } from '@/modules/experience/adapters/remote/api'
import type { ExperienceSourceRelation } from '@/modules/experience/contracts/types'
import { useExperienceSourcesStore } from '@/modules/experience/store'
import { sourceKey } from '@/modules/experience/store/pages'
import { restoreFileVersions } from './follow-up-sources'

interface SourceScopeTarget {
  ownerId: string
  conversationId: string | null
}

async function readCatalog(ownerId: string, conversationId: string | null) {
  const sources: ExperienceSourceRelation[] = []
  let after: string | undefined

  do {
    const page = await readSourceCatalogPage(ownerId, conversationId, after)

    sources.push(...page.sources)
    after = page.next
  } while (after)

  return sources
}

export function sourceScopeQuery(
  { ownerId, conversationId }: SourceScopeTarget,
  explicit = false,
) {
  const { revision } = useExperienceSourcesStore.getState()
  const root = [...sourceKey(ownerId), 'assistant', revision]

  const library = queryOptions({
    queryKey: [...root, 'library'],
    queryFn: () => readCatalog(ownerId, null),
  })

  if (!conversationId) return library

  return queryOptions({
    queryKey: [...root, conversationId, explicit ? 'links' : 'all'],
    queryFn: async () => {
      if (explicit)
        return getExperienceRelations({
          target: 'conversation',
          targetId: conversationId,
        })

      const [common, attachments] = await Promise.all([
        client.fetchQuery(library),
        readCatalog(ownerId, conversationId),
      ])

      return [...common, ...attachments]
    },
  })
}

export function peekSourceScope(target: SourceScopeTarget, explicit = false) {
  return client.getQueryData(sourceScopeQuery(target, explicit).queryKey)
}

export function resolveSubmissionScope(
  target: SourceScopeTarget,
  references: AiUserReference[],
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

  const catalog = peekSourceScope(target)

  if (catalog)
    return restoreFileVersions(
      catalog,
      history,
      target.ownerId,
      target.conversationId,
    )
}

export async function loadDefaultSources(
  target: SourceScopeTarget,
  history: AiMessage[],
) {
  const catalog = await client.fetchQuery(sourceScopeQuery(target))

  return restoreFileVersions(
    catalog,
    history,
    target.ownerId,
    target.conversationId,
  )
}
