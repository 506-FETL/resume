import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import { getOfflineResumeSummariesByIds } from '@/modules/resume/adapters/indexeddb/summaries'
import { getResumeLibraryParents } from '@/modules/resume/adapters/supabase/catalog/library'
import { RESUME_LIBRARY_PAGE_SIZE } from '@/modules/resume/contracts/catalog'
import { getErrorMessage } from '@/utils/error'
import type { ResumeItem } from '../items/item'
import type { LibraryGet, LibraryRuntime, LibrarySet } from './types'

// 搜索结果本身有上限，来源索引也只需保留最近两页及当前 UI 实际依赖的记录。
const RECENT_SUMMARIES = 2 * RESUME_LIBRARY_PAGE_SIZE

// 刷新保留的卡片仍要能打开原稿，但旧来源不能让新一轮查询跳过读回。
export function retainVisibleParents(state: ReturnType<LibraryGet>) {
  const previous: typeof state.libraryParents = {}
  const errors: typeof state.libraryParentErrors = {}

  for (const { parent_resume_id: id } of state.libraryItems) {
    if (!id) continue

    const source =
      id in state.libraryParents
        ? state.libraryParents[id]
        : state.libraryPreviousParents[id]

    if (source !== undefined) previous[id] = source
    else errors[id] = state.libraryParentErrors[id] || '原简历信息读取中断'
  }

  return {
    libraryParents: {},
    libraryPreviousParents: previous,
    libraryParentErrors: errors,
  }
}

// 空页回退时只核对新页依赖的页外来源。读齐整库后直接复用，否则让来源请求补读。
export function recheckPageParents(
  runtime: LibraryRuntime,
  set: LibrarySet,
  get: LibraryGet,
  items: ResumeItem[],
) {
  const ids = new Set<string>()

  for (const { parent_resume_id: id } of items) {
    if (id && !items.some((item) => item.resume_id === id)) ids.add(id)
  }

  if (!ids.size) return

  const state = get()
  const complete = state.getCompleteLibraryIndex(items)
  const parents = { ...state.libraryParents }
  const errors = { ...state.libraryParentErrors }

  for (const id of ids) {
    runtime.parentRequests.delete(id)
    delete errors[id]

    if (complete) parents[id] = complete.get(id) ?? null
    else delete parents[id]
  }

  set({ libraryParents: parents, libraryParentErrors: errors })
}

function staleSummaries(state: ReturnType<LibraryGet>, items: ResumeItem[]) {
  if (state.derivedJobsOpen) return []

  const keys = [
    ...Object.keys(state.libraryParents),
    ...Object.keys(state.libraryParentErrors),
  ]

  if (keys.length <= RECENT_SUMMARIES) return []

  const keep = new Set<string>()

  if (state.derivePendingFor) keep.add(state.derivePendingFor)

  for (const rows of [state.libraryItems, state.libraryPendingItems, items]) {
    for (const item of rows) {
      keep.add(item.resume_id)

      if (item.parent_resume_id) keep.add(item.parent_resume_id)
    }
  }

  return keys.filter((id) => !keep.has(id)).slice(0, -RECENT_SUMMARIES)
}

export function rememberLibraryItems(
  set: LibrarySet,
  get: LibraryGet,
  items: ResumeItem[],
) {
  const state = get()
  const stale = staleSummaries(state, items)

  const updates = items.filter(
    (item) => state.libraryParents[item.resume_id] !== item,
  )

  if (!updates.length && !stale.length) return

  set((state) => {
    const parents = { ...state.libraryParents }
    const errors = { ...state.libraryParentErrors }

    for (const id of stale) {
      delete parents[id]
      delete errors[id]
    }

    for (const item of updates) {
      parents[item.resume_id] = item
      delete errors[item.resume_id]
    }

    return { libraryParents: parents, libraryParentErrors: errors }
  })
}

export async function loadLibraryParents(
  runtime: LibraryRuntime,
  set: LibrarySet,
  get: LibraryGet,
  parentIds: string[],
) {
  const state = get()
  const ownerId = state.libraryAccountId
  const revision = runtime.revision
  const requests = runtime.parentRequests

  const needed = [...new Set(parentIds)].filter(
    (id) => !(id in state.libraryParents),
  )

  const fresh = needed.filter((id) => !requests.has(id))
  const local = fresh.filter(isOfflineResumeId)
  const cloud = fresh.filter((id) => !isOfflineResumeId(id))

  if (fresh.some((id) => state.libraryParentErrors[id])) {
    const errors = { ...state.libraryParentErrors }

    for (const id of fresh) delete errors[id]
    set({ libraryParentErrors: errors })
  }

  if (local.length) start(local, getOfflineResumeSummariesByIds(local))
  if (cloud.length)
    start(
      cloud,
      ownerId ? getResumeLibraryParents(ownerId, cloud) : Promise.resolve([]),
    )

  await Promise.all(needed.map((id) => requests.get(id)))

  function start(ids: string[], read: Promise<ResumeItem[]>) {
    const request = read
      .then((items) => {
        if (revision !== runtime.revision) return

        const found = new Map(items.map((item) => [item.resume_id, item]))

        set((current) => {
          const parents = { ...current.libraryParents }

          for (const id of ids) {
            if (requests.get(id) === request && !(id in parents))
              parents[id] = found.get(id) ?? null
          }

          return { libraryParents: parents }
        })
      })
      .catch((error: unknown) => {
        if (revision !== runtime.revision) return

        set((current) => {
          const errors = { ...current.libraryParentErrors }

          for (const id of ids) {
            if (requests.get(id) === request && !(id in current.libraryParents))
              errors[id] = getErrorMessage(error)
          }

          return { libraryParentErrors: errors }
        })
      })
      .finally(() => {
        for (const id of ids)
          if (requests.get(id) === request) requests.delete(id)
      })

    for (const id of ids) requests.set(id, request)
  }
}
