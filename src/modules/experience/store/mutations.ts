import {
  deleteExperienceSource,
  getExperienceSourceMetadata,
  renameExperienceSource,
} from '@/modules/experience/adapters/remote/api'
import {
  workspaceQueryClient as client,
  refreshQueries,
} from '@/lib/data/query-client'
import {
  ExperienceSourceError,
  type ExperienceSourceMetadata,
  type ExperienceSourceReadResult,
} from '@/modules/experience/contracts/types'
import type { ExperienceSlice, SourcePage } from './types'
import { contentKey } from './reads'
import { metadataKey, listsKey, sourceKey, renameSourcePages } from './pages'

function applyDeletion(
  owner: string,
  sourceId: string,
  source?: ExperienceSourceMetadata,
) {
  const queryKey = listsKey(owner)

  client.cancelQueries({ queryKey })

  client.setQueriesData<SourcePage>(
    { queryKey },
    (page) =>
      page && {
        ...page,
        items: page.items.flatMap((item) =>
          item.id !== sourceId ? item : source ? { ...item, ...source } : [],
        ),
      },
  )

  client.removeQueries({ queryKey: [...sourceKey(owner), 'read', sourceId] })

  client.removeQueries({
    queryKey: [...sourceKey(owner), 'original', sourceId],
  })

  const metadata = metadataKey(owner, sourceId)

  client.cancelQueries({ queryKey: metadata })
  client.setQueryData(metadata, source ?? null)
  client.invalidateQueries({ queryKey })
}

export const createMutationsSlice =
  (
    unknownDeletions: Set<string>,
  ): ExperienceSlice<'invalidate' | 'rename' | 'remove'> =>
  (set, get) => ({
    invalidate(sourceId) {
      const { ownerId } = get()

      refreshQueries({
        queryKey: sourceKey(ownerId),
        predicate: ({ queryKey }) =>
          queryKey[2] === 'list' || !sourceId || queryKey[3] === sourceId,
      })

      set((state) => ({ revision: state.revision + 1 }))
    },
    async rename(sourceId, name, expectedName, signal) {
      const { generation, ownerId, revision } = get()

      if (!ownerId) throw new Error('请先登录后使用职业档案。')

      const metadata = metadataKey(ownerId, sourceId)

      // 列表改名时可能还没读过元数据。登记查询但不发请求，让本条上传也能使它失效。
      const before = client
        .getQueryCache()
        .build(client, { queryKey: metadata }).state

      const source = await renameExperienceSource(
        sourceId,
        name,
        expectedName,
        signal,
      )

      if (get().generation !== generation) return source

      const latest = client.getQueryState<ExperienceSourceMetadata | null>(
        metadata,
      )

      // 上传已经刷新了本条资料，不能用旧回执取消仍在读取的新版本。
      if (
        latest?.isInvalidated &&
        (latest.fetchStatus !== 'idle' || get().revision !== revision)
      )
        return source

      if (
        latest !== before &&
        latest?.data?.currentVersionId !== source.currentVersionId
      ) {
        if (get().revision === revision) get().invalidate(sourceId)

        return source
      }

      const queryKey = [...sourceKey(ownerId), 'read', sourceId]

      client.cancelQueries({ queryKey })

      for (const [
        key,
        result,
      ] of client.getQueriesData<ExperienceSourceReadResult>({ queryKey })) {
        if (
          !result ||
          (key[4] === null && result.version.id !== source.currentVersionId)
        ) {
          client.invalidateQueries({ queryKey: key, exact: true })
        } else if (!client.getQueryState(key)?.isInvalidated) {
          client.setQueryData(key, { ...result, source })
        }
      }

      if (source.currentVersionId) {
        const exact = client.getQueryState<ExperienceSourceReadResult>(
          contentKey(ownerId, sourceId, source.currentVersionId),
        )

        if (exact?.data && !exact.isInvalidated)
          client.setQueryData(contentKey(ownerId, sourceId), exact.data)
      }

      client.cancelQueries({ queryKey: metadata })
      client.setQueryData(metadata, source)
      renameSourcePages(ownerId, source)
      set((state) => ({ revision: state.revision + 1 }))

      return source
    },
    async remove(sourceId, revision, signal) {
      const { generation, ownerId } = get()

      if (!ownerId) throw new Error('请先登录后使用职业档案。')

      const deletionKey = `${generation}:${sourceId}`

      try {
        const prior = unknownDeletions.has(deletionKey)
          ? await getExperienceSourceMetadata([sourceId], signal, ownerId)
          : null

        if (get().generation !== generation)
          throw new Error('账号已切换，请重新确认。')
        if (!prior?.missingIds.includes(sourceId))
          await deleteExperienceSource(ownerId, sourceId, revision, signal)
      } catch (error) {
        if (
          !(error instanceof ExperienceSourceError) ||
          error.outcome !== 'unknown'
        )
          throw error

        unknownDeletions.add(deletionKey)

        const status = await getExperienceSourceMetadata(
          [sourceId],
          signal,
          ownerId,
        ).catch(() => null)

        if (get().generation !== generation) throw error
        if (!status?.missingIds.includes(sourceId)) {
          const source = status?.items.find((item) => item.id === sourceId)

          if (source) {
            applyDeletion(ownerId, sourceId, source)
            set((state) => ({ revision: state.revision + 1 }))
          } else get().invalidate(sourceId)

          throw error
        }
      }

      unknownDeletions.delete(deletionKey)

      if (get().generation === generation) {
        applyDeletion(ownerId, sourceId)
        set((state) => ({ revision: state.revision + 1 }))
      }
    },
  })
