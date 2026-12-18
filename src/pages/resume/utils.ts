import type { ResumeListState } from '@/store/resume-library'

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
