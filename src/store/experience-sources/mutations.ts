import {
  deleteExperienceSource,
  renameExperienceSource,
} from '@/modules/experience/adapters/remote/api'
import { getExperienceSourceMetadata } from '@/modules/experience/adapters/remote/api'

import { ExperienceSourceError } from '@/modules/experience/contracts/types'

import { workspaceQueryClient } from '@/lib/data/query-client'
import type { ExperienceSlice } from './types'
import { unknownDeletions, sourceReadKey } from './runtime'
import { renameSourcePages } from './page-cache'

export const createMutationsSlice: ExperienceSlice<
  'invalidate' | 'rename' | 'remove'
> = (set, get) => ({
  invalidate(sourceId) {
    workspaceQueryClient.removeQueries({
      queryKey: ['experience-sources'],
      predicate: (query) => query.state.fetchStatus !== 'fetching',
    })

    set((state) => ({
      metadata: {},
      originals: Object.fromEntries(
        Object.entries(state.originals).filter(
          ([key]) => sourceId && JSON.parse(key)[0] !== sourceId,
        ),
      ),
      stalePages: Object.fromEntries(
        Object.keys(state.pages).map((key) => [key, true as const]),
      ),
      staleReads: {
        ...state.staleReads,
        ...Object.fromEntries(
          Object.entries(state.reads)
            .filter(([, value]) => !sourceId || value.source.id === sourceId)
            .map(([key]) => [key, true as const]),
        ),
      },
      revision: state.revision + 1,
    }))
  },
  async rename(sourceId, name, expectedName, signal) {
    const { generation, revision } = get()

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
      set((state) => {
        const reads = { ...state.reads }
        const staleReads = { ...state.staleReads }

        for (const [key, read] of Object.entries(reads)) {
          if (read.source.id !== sourceId) continue

          reads[key] = { ...read, source }

          if (
            !JSON.parse(key)[1] &&
            read.version.id !== source.currentVersionId
          )
            staleReads[key] = true
        }

        if (source.currentVersionId) {
          const exact = sourceReadKey(sourceId, source.currentVersionId)
          const current = sourceReadKey(sourceId)

          if (reads[exact] && !staleReads[exact]) {
            reads[current] = reads[exact]
            delete staleReads[current]
          }
        }

        const metadata = Object.fromEntries(
          Object.entries(state.metadata).filter(
            ([, value]) => value.status !== 'loading',
          ),
        )

        return {
          ...renameSourcePages(state, source),
          reads,
          staleReads,
          metadata: { ...metadata, [sourceId]: { status: 'ready', source } },
          revision: state.revision + 1,
        }
      })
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
        get().invalidate(sourceId)

        if (status) {
          const source = status.items.find((item) => item.id === sourceId)

          if (source)
            set((state) => ({
              metadata: {
                ...state.metadata,
                [sourceId]: { status: 'ready', source },
              },
              reads: Object.fromEntries(
                Object.entries(state.reads).filter(
                  ([, read]) => read.source.id !== sourceId,
                ),
              ),
              pages: Object.fromEntries(
                Object.entries(state.pages).map(([key, page]) => [
                  key,
                  {
                    ...page,
                    items: page.items.map((item) =>
                      item.id === sourceId ? { ...item, ...source } : item,
                    ),
                  },
                ]),
              ),
            }))
        }

        throw error
      }
    }

    unknownDeletions.delete(deletionKey)

    if (get().generation === generation) {
      set((state) => ({
        pages: Object.fromEntries(
          Object.entries(state.pages).map(([key, page]) => [
            key,
            {
              ...page,
              items: page.items.filter((item) => item.id !== sourceId),
            },
          ]),
        ),
        reads: Object.fromEntries(
          Object.entries(state.reads).filter(
            ([, read]) => read.source.id !== sourceId,
          ),
        ),
      }))

      get().invalidate(sourceId)

      set((state) => ({
        metadata: { ...state.metadata, [sourceId]: { status: 'missing' } },
      }))
    }
  },
})
