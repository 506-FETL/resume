import { backgroundFailure } from '@/lib/diagnostics'

export async function preloadTemplateGallery() {
  const params = new URLSearchParams(window.location.search)
  const visit = window.history.state?.key ?? 'default'

  const [
    { workspaceQueryClient: client },
    { galleryQuery, facetsQuery },
    { useTemplatePageStore },
  ] = await Promise.all([
    import('@/lib/data/query-client'),
    import('@/modules/template/store/catalog'),
    import('@/pages/template/store'),
  ])

  client.prefetchQuery(facetsQuery)

  const {
    styleFilter: style,
    layoutFilter: layout,
    previewOpen,
  } = useTemplatePageStore.getState()

  if (previewOpen) return
  if (!params.has('preview')) {
    return client.prefetchInfiniteQuery(galleryQuery({ style, layout }))
  }

  if (window.matchMedia('(max-width: 767px)').matches)
    import('@/components/ui/drawer').catch(backgroundFailure.script)

  import('@/pages/template/components/preview-dialog/content').catch(
    backgroundFailure.script,
  )

  const { linkedTemplateQuery } = await import('@/modules/template/store')
  const query = linkedTemplateQuery(params, visit)

  if (!query.queryKey[1]) return

  const item = await client.fetchQuery(query)

  if (item) {
    const { prefetchTemplatePreview } =
      await import('@/modules/template/flows/catalog/utils')

    await prefetchTemplatePreview(item, item.defaultExample)
  }
}
