import {
  workspaceQueryClient as client,
  WORKSPACE_STALE_TIME,
} from '@/lib/data/query-client'
import type { ExperienceSource } from '@/modules/experience/contracts/types'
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
  function cached(start: number, filter?: SourceKind) {
    const entry = client
      .getQueryCache()
      .find<SourcePage>({ queryKey: pageKey(ownerId, query, start, filter) })

    if (entry && !entry.isStaleByTime(WORKSPACE_STALE_TIME))
      return entry.state.data
  }

  const exact = cached(offset, kind)

  if (exact || !kind) return exact

  const first = cached(0)

  if (!first) return

  const all: ExperienceSource[] = []

  for (let start = 0; start < first.total; start += 10) {
    const page = cached(start)

    if (
      !page ||
      page.total !== first.total ||
      page.items.length !== Math.min(10, first.total - start)
    )
      return

    all.push(...page.items)
  }

  if (new Set(all.map((source) => source.id)).size !== first.total) return

  const filtered = all.filter((source) =>
    kind === 'paste' ? source.kind === 'paste' : source.kind !== 'paste',
  )

  return {
    items: filtered.slice(offset, offset + 10),
    total: filtered.length,
    hasMore: offset + 10 < filtered.length,
  }
}

export function renameSourcePages(owner: string, source: ExperienceSource) {
  const queryKey = listsKey(owner)

  client.cancelQueries({ queryKey })

  for (const [key, page] of client.getQueriesData<SourcePage>({ queryKey })) {
    if (!page) {
      client.invalidateQueries({ queryKey: key, exact: true })
      continue
    }

    const [, , , query, kind, offset] = key as ReturnType<typeof pageKey>

    const first = getCachedSourcePage(
      { ownerId: owner },
      query,
      0,
      kind ?? undefined,
    )

    const previous = first?.items.find((item) => item.id === source.id)

    const canPromote =
      !query &&
      first &&
      previous?.kind === source.kind &&
      first.items.every(
        (item) =>
          item.id === source.id ||
          Date.parse(source.updatedAt) > Date.parse(item.updatedAt),
      )

    if (canPromote && offset === 0) {
      client.setQueryData(key, {
        ...page,
        items: [source, ...page.items.filter((item) => item.id !== source.id)],
      })
    } else if (!canPromote) {
      if (page.items.some((item) => item.id === source.id))
        client.setQueryData(key, {
          ...page,
          items: page.items.map((item) =>
            item.id === source.id ? source : item,
          ),
        })

      client.invalidateQueries({ queryKey: key, exact: true })
    }
  }
}

export const metadataKey = (owner: string | null, id: string) =>
  [...sourceKey(owner), 'metadata', id] as const
