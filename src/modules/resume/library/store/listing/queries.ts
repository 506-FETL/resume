import type { ResumeItem } from '../items/item'
import type { ResumeLibraryFilter } from '@/modules/resume/contracts/catalog'
import type { ResumeLibraryCounts } from '../library/queries'

// 保留微秒，只统一 REST 与 Realtime 表示同一 UTC 时间时的格式差异。
export function resumeVersion(value?: string) {
  return value?.replace(' ', 'T').replace(/(?:Z|\+00(?::?00)?)$/u, '')
}

export function getFilterTotal(
  counts: ResumeLibraryCounts,
  filter: ResumeLibraryFilter,
) {
  return filter === 'roots'
    ? counts.roots
    : filter === 'variants'
      ? counts.readyVariants
      : counts.all
}

export function compareResumes(a: ResumeItem, b: ResumeItem) {
  const time =
    (b.updated_at ? new Date(b.updated_at).getTime() : -Infinity) -
    (a.updated_at ? new Date(a.updated_at).getTime() : -Infinity)

  return (
    time || (a.resume_id < b.resume_id ? 1 : a.resume_id > b.resume_id ? -1 : 0)
  )
}
