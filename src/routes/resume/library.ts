import { backgroundFailure } from '@/lib/diagnostics'

export function preloadResumeLibrary(owner: string | null) {
  Promise.all([
    import('@/lib/data/query-client'),
    import('@/modules/resume/library/store'),
    import('@/modules/resume/library/store/library/queries'),
  ])
    .then(
      ([
        { workspaceQueryClient: client },
        { default: library },
        { libraryQuery, libraryCountsQuery },
      ]) => {
        const { filterMode, libraryQuery: search } = library.getState()

        if (owner)
          import('@/pages/resume/store/cards')
            .then((m) => m.preloadCards())
            .catch(backgroundFailure.script)

        client.prefetchInfiniteQuery(libraryQuery(owner, filterMode, search))
        client.prefetchQuery(libraryCountsQuery(owner))

        if (search) client.prefetchQuery(libraryCountsQuery(owner, search))
      },
    )
    .catch(backgroundFailure.request)
}
