import { backgroundFailure } from '@/lib/diagnostics'
import { warmCatalogValidation } from '@/modules/template/application/validation'
import { normalizePath, paths } from '../policy'

export function isTemplateGallery(pathname: string) {
  return normalizePath(pathname) === paths.template
}

let visit: object | undefined
let leave: (() => void) | undefined

let linked:
  | { id: string; request: ReturnType<typeof fetchLinkedTemplate> }
  | undefined

let deferredCatalog: (() => void) | undefined

async function fetchLinkedTemplate(id: string) {
  warmCatalogValidation()

  const { resumeTemplateSource } =
    await import('@/modules/template/adapters/source')

  const entry = resumeTemplateSource.getTemplateCatalogEntry(id, {
    force: true,
  })

  // 明确选用模板时，弹窗代码与上架检查并行。只有命中后才读取模板内容。
  if (window.matchMedia('(max-width: 767px)').matches)
    import('@/components/ui/drawer').catch(backgroundFailure.script)

  import('@/pages/template/components/preview-dialog/content').catch(
    backgroundFailure.script,
  )

  return entry
}

export function readLinkedTemplate(id: string) {
  if (linked?.id === id) return linked.request

  const request = fetchLinkedTemplate(id)

  linked = { id, request }

  request
    .then(async (entry) => {
      if (
        !entry?.listed ||
        entry.item.templateId !== id ||
        linked?.request !== request
      )
        return

      const { prefetchTemplatePreview } =
        await import('@/modules/template/flows/catalog/utils')

      if (linked?.request === request)
        await prefetchTemplatePreview(entry.item, entry.item.defaultExample)
    })
    .catch(backgroundFailure.request)

  return request
}

export function releaseLinkedTemplate() {
  linked = undefined
  deferredCatalog?.()
  deferredCatalog = undefined
}

export function selectTemplateGallery(
  selected: boolean,
  preload?: () => Promise<unknown>,
) {
  if (!selected) {
    visit = undefined
    linked = undefined
    deferredCatalog = undefined
    leave?.()
    leave = undefined

    return
  }
  if (visit || !isTemplateGallery(window.location.pathname)) return

  const current = {}

  visit = current

  const ids = new URLSearchParams(window.location.search).getAll('preview')

  if (ids.length === 1 && ids[0]) readLinkedTemplate(ids[0])

  preload?.().catch(backgroundFailure.script)

  Promise.all([
    import('@/modules/template/store/gallery-catalog'),
    import('@/pages/template/store'),
  ])
    .then(([{ useTemplateGalleryCatalog }, { useTemplatePageStore }]) => {
      if (visit !== current) return

      const { loadCatalog, loadFacets } = useTemplateGalleryCatalog.getState()

      function loadGrid() {
        const { styleFilter: style, layoutFilter: layout } =
          useTemplatePageStore.getState()

        loadCatalog({ style, layout })
      }

      // 直达时保留筛选入口用于回焦，避免后台列表和缩略图抢占预览带宽。
      if (linked) deferredCatalog = loadGrid
      else loadGrid()

      loadFacets()

      const unsubscribe = useTemplatePageStore.subscribe((next, previous) => {
        if (
          next.styleFilter !== previous.styleFilter ||
          next.layoutFilter !== previous.layoutFilter
        )
          loadGrid()
      })

      leave = () => {
        unsubscribe()

        useTemplatePageStore.setState({
          previewOpen: false,
          previewStep: 'preview',
          previewTarget: null,
          selectedTemplateId: null,
          previewTrigger: null,
        })
      }
    })
    .catch(() => {
      if (visit === current) visit = undefined
    })
}
