import type { ResumeListState } from '@/store/resume-library'

export function isEmptyLibrary(
  state: Pick<
    ResumeListState,
    | 'libraryHasLoaded'
    | 'libraryLoading'
    | 'libraryError'
    | 'libraryItems'
    | 'libraryTotal'
    | 'filterMode'
    | 'libraryQuery'
    | 'librarySearchInput'
  >,
) {
  return (
    state.libraryHasLoaded &&
    !state.libraryLoading &&
    !state.libraryError &&
    !state.libraryQuery &&
    !state.librarySearchInput &&
    state.filterMode === 'all' &&
    state.libraryItems.length === 0 &&
    state.libraryTotal === 0
  )
}
