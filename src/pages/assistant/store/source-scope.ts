import { queryOptions } from '@tanstack/react-query'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import type {
  AiMessage,
  AiUserReference,
} from '@/modules/assistant/contracts/types'
import { freezeSourceScope } from '@/modules/assistant/domain/source-scope'
import { readSourceCatalogPage } from '@/modules/experience/adapters/remote/source-catalog'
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

export function sourceScopeQuery({
  ownerId,
  conversationId,
}: SourceScopeTarget) {
  const { revision } = useExperienceSourcesStore.getState()
  const root = [...sourceKey(ownerId), 'assistant', revision]

  const library = queryOptions({
    queryKey: [...root, 'library'],
    queryFn: () => readCatalog(ownerId, null),
  })

  if (!conversationId) return library

  return queryOptions({
    queryKey: [...root, conversationId],
    queryFn: async () => {
      const [common, attachments] = await Promise.all([
        client.fetchQuery(library),
        readCatalog(ownerId, conversationId),
      ])

      return [...common, ...attachments]
    },
  })
}

export function peekSourceScope(target: SourceScopeTarget) {
  return client.getQueryData(sourceScopeQuery(target).queryKey)
}

export function resolveSubmissionScope(
  target: SourceScopeTarget,
  references: AiUserReference[],
  history: AiMessage[],
) {
  const explicit = freezeSourceScope([], references)

  if (explicit.length) return explicit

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
