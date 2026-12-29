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
      const { generation, revision, ownerId } = get()

      if (!ownerId) throw new Error('请先登录后使用职业档案。')

      let source = await renameExperienceSource(
        sourceId,
        name,
        expectedName,
        signal,
      )

      // 上传回执可能先让旧版本失效。此时只接纳当前档案，不用改名回执恢复旧版本。
      if (get().generation === generation && get().revision !== revision) {
        const latest = await get().read(
          sourceId,
          undefined,
          0,
          true,
          undefined,
          1,
        )

        source = latest.source

        if (source.name !== name)
          throw new ExperienceSourceError(
            '资料名称已更改，请确认后再保存。',
            'source_name_conflict',
            'rejected',
            source.name,
          )
      }

      if (get().generation === generation) {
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

        const metadata = metadataKey(ownerId, sourceId)

        client.cancelQueries({ queryKey: metadata })
        client.setQueryData(metadata, source)
        renameSourcePages(ownerId, source)
        set((state) => ({ revision: state.revision + 1 }))
      }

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
