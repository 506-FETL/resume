import {
  downloadExperienceSource,
  listExperienceSources,
  readExperienceSource,
} from '@/modules/experience/adapters/remote/api'
import { listArchivePage } from '@/modules/experience/adapters/remote/list-page'
import type { ExperienceSourceReadResult } from '@/modules/experience/contracts/types'
import { workspaceQueryClient } from '@/lib/data/query-client'
import { getCachedSourcePage } from './page-cache'
import { takeExperiencePreload } from './preload'
import { sourceReadKey, sourceRequestKey } from './runtime'
import type { ExperienceSlice, SourcePage } from './types'

export const createReadsSlice: ExperienceSlice<'load' | 'read' | 'original'> = (
  set,
  get,
) => ({
  async load(query = '', offset = 0, refresh = false, kind) {
    const state = get()
    const key = JSON.stringify([query, offset, kind])
    const requestKey = sourceRequestKey(state, 'list', key)

    if (!state.ownerId) throw new Error('请先登录后使用职业档案。')

    const cached = !refresh
      ? getCachedSourcePage(state, query, offset, kind)
      : undefined

    const opening = takeExperiencePreload<SourcePage>(requestKey)

    if (cached) return cached
    if (!refresh && opening) return opening

    const ownerId = state.ownerId

    const queryKey = [
      'experience-sources',
      ownerId,
      state.generation,
      state.revision,
      'list',
      key,
    ] as const

    if (refresh) {
      workspaceQueryClient.removeQueries({ queryKey, exact: true })
    }

    return workspaceQueryClient.fetchQuery({
      queryKey,
      staleTime: 0,
      gcTime: 0,
      queryFn: async () => {
        // 搜索词可能包含私有资料名称，继续放在 POST 正文中。
        const result = await (query
          ? listExperienceSources({ query, offset, limit: 10, kind })
          : listArchivePage(ownerId, offset, kind))

        if (get().generation !== state.generation)
          throw new Error('账户已切换，请重新读取。')
        if (get().revision !== state.revision)
          throw new Error('资料已更新，请重新读取。')

        set((current) => {
          const stalePages = { ...current.stalePages }
          const firstKey = JSON.stringify([query, 0, kind])
          const first = current.pages[firstKey]

          if (first && !stalePages[firstKey] && first.total !== result.total) {
            for (const cachedKey of Object.keys(current.pages))
              stalePages[cachedKey] = true
          }

          delete stalePages[key]

          return { pages: { ...current.pages, [key]: result }, stalePages }
        })

        return result
      },
    })
  },
  async read(
    sourceId,
    versionId,
    offset = 0,
    refresh = false,
    blockIds,
    limit = 20,
  ) {
    const state = get()
    const key = sourceReadKey(sourceId, versionId, offset, blockIds, limit)
    const requestKey = sourceRequestKey(state, 'read', key)

    const opening =
      takeExperiencePreload<ExperienceSourceReadResult>(requestKey)

    if (!state.ownerId) throw new Error('请先登录后使用职业档案。')
    if (!refresh && state.reads[key] && !state.staleReads[key])
      return state.reads[key]
    if (!refresh && opening) return opening

    const queryKey = [
      'experience-sources',
      state.ownerId,
      state.generation,
      state.revision,
      'read',
      key,
    ] as const

    if (refresh) {
      workspaceQueryClient.removeQueries({ queryKey, exact: true })
    }

    return workspaceQueryClient.fetchQuery({
      queryKey,
      staleTime: 0,
      gcTime: 0,
      queryFn: async () => {
        const result = await readExperienceSource({
          sourceId,
          versionId,
          offset,
          blockIds,
          limit,
        })

        if (get().generation !== state.generation)
          throw new Error('账户已切换，请重新读取。')
        if (get().revision !== state.revision)
          throw new Error('资料已更新，请重新读取。')

        set((current) => {
          const staleReads = { ...current.staleReads }

          const versionKey = versionId
            ? key
            : sourceReadKey(
                sourceId,
                result.version.id,
                offset,
                blockIds,
                limit,
              )

          delete staleReads[key]
          delete staleReads[versionKey]

          return {
            reads: { ...current.reads, [key]: result, [versionKey]: result },
            staleReads,
          }
        })

        return result
      },
    })
  },
  async original(sourceId, versionId) {
    const state = get()
    const key = JSON.stringify([sourceId, versionId])

    if (!state.ownerId) throw new Error('请先登录后使用职业档案。')
    if (state.originals[key]) return state.originals[key]

    const queryKey = [
      'experience-sources',
      state.ownerId,
      state.generation,
      state.revision,
      'original',
      key,
    ] as const

    return workspaceQueryClient.fetchQuery({
      queryKey,
      staleTime: 0,
      gcTime: 0,
      queryFn: async () => {
        const blob = await downloadExperienceSource({ sourceId, versionId })

        if (
          get().generation !== state.generation ||
          get().revision !== state.revision
        )
          throw new Error('档案已更新，请重新读取。')

        set((current) => ({
          originals: { ...current.originals, [key]: blob },
        }))

        return blob
      },
    })
  },
})
