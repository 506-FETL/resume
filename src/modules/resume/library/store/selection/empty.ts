import type { ResumeListState } from '@/modules/resume/library/store'

export function isEmptyLibrary(
  state: Pick<
    ResumeListState,
    | 'libraryHasLoaded'
    | 'libraryLoading'
    | 'libraryCounts'
    | 'libraryCountsError'
    | 'libraryError'
    | 'libraryItems'
    | 'libraryTotal'
    | 'filterMode'
    | 'libraryQuery'
    | 'librarySearchInput'
  >,
) {
  // 刷新中的总数可能沿用旧页。只有全库计数也确认为空，才保留“开始写第一份简历”。
  const confirmedEmpty =
    !state.libraryCountsError && state.libraryCounts?.all === 0

  return (
    state.libraryHasLoaded &&
    (!state.libraryLoading || confirmedEmpty) &&
    !state.libraryError &&
    !state.libraryQuery &&
    !state.librarySearchInput &&
    state.filterMode === 'all' &&
    state.libraryItems.length === 0 &&
    (state.libraryTotal === 0 ||
      (state.libraryTotal === null && confirmedEmpty))
  )
}
