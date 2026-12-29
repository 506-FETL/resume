import type { ResumeItem } from '../items/item'
import type { ResumeFilterMode } from '../selection/resume-ui'
import type { ResumeLibraryCounts } from '../library/cache-model'
import { RESUME_LIBRARY_PAGE_SIZE } from '@/modules/resume/contracts/catalog'

// 保留微秒，只统一 REST 与 Realtime 表示同一 UTC 时间时的格式差异。
export function resumeVersion(value?: string) {
  return value?.replace(' ', 'T').replace(/(?:Z|\+00(?::?00)?)$/u, '')
}

export function getFilterTotal(
  counts: ResumeLibraryCounts,
  filter: ResumeFilterMode,
) {
  return filter === 'roots'
    ? counts.roots
    : filter === 'variants'
      ? counts.readyVariants
      : counts.all
}

export function getLibraryPageNumber(requestedPage: number, total: number) {
  return Math.max(
    1,
    Math.min(requestedPage, Math.ceil(total / RESUME_LIBRARY_PAGE_SIZE)),
  )
}

export function compareResumes(a: ResumeItem, b: ResumeItem) {
  const time =
    (b.updated_at ? new Date(b.updated_at).getTime() : -Infinity) -
    (a.updated_at ? new Date(a.updated_at).getTime() : -Infinity)

  return (
    time || (a.resume_id < b.resume_id ? 1 : a.resume_id > b.resume_id ? -1 : 0)
  )
}
