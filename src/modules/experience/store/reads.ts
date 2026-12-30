import {
  isCancelledError,
  queryOptions,
  type FetchQueryOptions,
  type QueryKey,
} from '@tanstack/react-query'
import {
  downloadExperienceSource,
  listExperienceSources,
  readExperienceSource,
} from '@/modules/experience/adapters/remote/api'
import { listArchivePage } from '@/modules/experience/adapters/remote/list-page'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { pageKey, sourceKey, type SourceKind } from './pages'
import type { ExperienceSlice } from './types'

function requireOwner(owner: string | null) {
  if (!owner) throw new Error('请先登录后使用职业档案。')

  return owner
}

export function sourcePageQuery(
  ownerId: string | null,
  query = '',
  offset = 0,
  kind?: SourceKind,
) {
  const queryKey = pageKey(ownerId, query, offset, kind)

  return queryOptions({
    queryKey,
    enabled: !!ownerId,
    retryOnMount: false,
    queryFn: async () => {
      const owner = requireOwner(ownerId)

      // 搜索词可能包含私有资料名称，继续放在 POST 正文中。
      return query
        ? listExperienceSources({ query, offset, limit: 10, kind })
        : listArchivePage(owner, offset, kind)
    },
  })
}

export const contentKey = (
  owner: string | null,
  sourceId: string,
  versionId?: string,
  offset = 0,
  blockIds?: string[],
  limit = 20,
) =>
  [
    ...sourceKey(owner),
    'read',
    sourceId,
    versionId ?? null,
    offset,
    blockIds ?? null,
    limit,
  ] as const

export function sourceReadQuery(
  owner: string | null,
  sourceId: string,
  versionId?: string,
  offset = 0,
  blockIds?: string[],
  limit = 20,
) {
  return queryOptions({
    queryKey: contentKey(owner, sourceId, versionId, offset, blockIds, limit),
    enabled: !!owner,
    retryOnMount: false,
    queryFn: async (context) => {
      requireOwner(owner)

      const result = await readExperienceSource({
        sourceId,
        versionId,
        offset,
        blockIds,
        limit,
      })

      context.signal.throwIfAborted()

      if (!versionId) {
        const exact = contentKey(
          owner,
          sourceId,
          result.version.id,
          offset,
          blockIds,
          limit,
        )

        client.setQueryData(exact, result)
      }

      return result
    },
  })
}

export function originalQuery(
  owner: string | null,
  sourceId: string,
  versionId: string,
) {
  return queryOptions({
    queryKey: [...sourceKey(owner), 'original', sourceId, versionId] as const,
    enabled: !!owner,
    retryOnMount: false,
    queryFn: () => {
      requireOwner(owner)

      return downloadExperienceSource({ sourceId, versionId })
    },
  })
}

async function read<T, K extends QueryKey>(
  options: FetchQueryOptions<T, Error, T, K>,
  refresh = false,
) {
  if (refresh)
    client.invalidateQueries({
      queryKey: options.queryKey,
      exact: true,
      refetchType: 'none',
    })

  try {
    return await client.fetchQuery(options)
  } catch (error) {
    if (isCancelledError(error))
      throw new Error('账户已切换或资料已更新，请重新读取。')

    throw error
  }
}

export const createReadsSlice: ExperienceSlice<'read' | 'original'> = (
  _set,
  get,
) => ({
  read(sourceId, versionId, offset = 0, refresh = false, blockIds, limit = 20) {
    return read(
      sourceReadQuery(
        get().ownerId,
        sourceId,
        versionId,
        offset,
        blockIds,
        limit,
      ),
      refresh,
    )
  },
  original(sourceId, versionId) {
    return read(originalQuery(get().ownerId, sourceId, versionId))
  },
})
