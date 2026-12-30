import {
  workspaceQueryClient as client,
  WORKSPACE_STALE_TIME,
} from '@/lib/data/query-client'
import type { SourcePage } from './types'

export type SourceKind = 'files' | 'paste'

export const sourceKey = (owner: string | null) =>
  ['experience-sources', owner] as const

export const listsKey = (owner: string | null) =>
  [...sourceKey(owner), 'list'] as const

export const pageKey = (
  owner: string | null,
  query: string,
  offset: number,
  kind?: SourceKind,
) => [...listsKey(owner), query, kind ?? null, offset] as const

export function getCachedSourcePage(
  { ownerId }: { ownerId: string | null },
  query: string,
  offset: number,
  kind?: SourceKind,
): SourcePage | undefined {
  const entry = client
    .getQueryCache()
    .find<SourcePage>({ queryKey: pageKey(ownerId, query, offset, kind) })

  if (entry && !entry.isStaleByTime(WORKSPACE_STALE_TIME))
    return entry.state.data
}

export const metadataKey = (owner: string | null, id: string) =>
  [...sourceKey(owner), 'metadata', id] as const
