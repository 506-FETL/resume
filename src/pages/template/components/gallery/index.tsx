import { useCallback, useState, type MouseEvent } from 'react'
import { ScanSearch } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import {
  TemplateGridSkeleton,
  TemplateProofSkeleton,
} from '@/app/page-skeletons/template'
import TemplateResourceStatus from '@/modules/template/ui/template-resource-status'
import { Button } from '@/components/ui/button'
import GalleryLayout from '@/modules/template/flows/catalog/components/gallery-layout'
import { useDelayedBusy } from '@/hooks/timing/use-delayed-busy'
import { useSharedLayoutId } from '@/hooks/rendering/use-shared-layout-id'
import { catalogQueryKey } from '@/modules/template/contracts/catalog-keys'
import { useTemplateGalleryCatalog } from '@/modules/template/store/gallery-catalog'
import { useGalleryNavigation } from '../../hooks/use-gallery-navigation'
import { useTemplatePageStore } from '../../store'
import CatalogFooter from '../catalog-footer'
import LinkedPreview from '../linked-preview'
import PaperPreview from '../paper-preview'
import TemplateCard from '../template-card'
import TemplateFilters from '../template-filters'

export default function Gallery() {
  const { catalog, refreshingCatalog, catalogRefreshError, loadCatalog } =
    useTemplateGalleryCatalog(
      useShallow(
        ({ catalog, refreshingCatalog, catalogRefreshError, loadCatalog }) => ({
          catalog,
          refreshingCatalog,
          catalogRefreshError,
          loadCatalog,
        }),
      ),
    )

  const { styleFilter, layoutFilter, resetFilters } = useTemplatePageStore(
    useShallow(({ styleFilter, layoutFilter, resetFilters }) => ({
      styleFilter,
      layoutFilter,
      resetFilters,
    })),
  )

  const filtered = !!(styleFilter || layoutFilter)

  const selectionKey = useTemplateGalleryCatalog((state) =>
    state.refreshingCatalog ? undefined : catalogQueryKey(state.catalogQuery),
  )

  const selectionGroup = useSharedLayoutId(selectionKey)

  const ready = catalog.status === 'ready'
  const items = ready ? catalog.data : []
  const showRefreshing = useDelayedBusy(ready && refreshingCatalog)
  const [split, setSplit] = useState(false)

  // 分栏由容器样式决定。只在有模板时观察预览栏，避免监听已移除的骨架。
  const measure = useCallback((node: HTMLDivElement | null) => {
    if (!node) return

    const observer = new ResizeObserver(([entry]) => {
      setSplit(entry.contentRect.width > 0)
    })

    observer.observe(node)

    return () => {
      observer.disconnect()
      setSplit(false)
    }
  }, [])

  const { grid, active, select, direction, previous, next } =
    useGalleryNavigation(items, split)

  function retry() {
    loadCatalog({ style: styleFilter, layout: layoutFilter }, true)
  }

  function clear(event: MouseEvent<HTMLButtonElement>) {
    event.currentTarget
      .closest('.template-directory')
      ?.querySelector<HTMLButtonElement>('header button')
      ?.focus({ preventScroll: true })

    resetFilters()
  }

  const feedback = catalogRefreshError ? (
    <div
      role='alert'
      className='mx-5 mb-3 flex items-center gap-3 text-xs text-destructive'
    >
      筛选结果加载失败，当前保留上次结果
      <Button variant='outline' size='sm' onClick={retry}>
        重试
      </Button>
    </div>
  ) : ready && refreshingCatalog ? (
    <span
      role='status'
      className={
        showRefreshing ? 'mx-5 mb-2 text-xs text-muted-foreground' : 'sr-only'
      }
    >
      正在更新筛选结果
    </span>
  ) : null

  const preview = active ? (
    split ? (
      <PaperPreview
        item={active}
        previous={previous}
        next={next}
        direction={direction}
      />
    ) : (
      <TemplateProofSkeleton />
    )
  ) : !ready && catalog.status !== 'error' ? (
    <TemplateProofSkeleton />
  ) : null

  return (
    <GalleryLayout
      filters={<TemplateFilters onReset={clear} />}
      preview={preview}
      previewRef={active ? measure : undefined}
      feedback={
        <>
          <LinkedPreview />
          {feedback}
        </>
      }
    >
      {catalog.status === 'error' ? (
        <TemplateResourceStatus error={catalog.error.message} onRetry={retry} />
      ) : !ready ? (
        <TemplateGridSkeleton />
      ) : active ? (
        <>
          <div data-template-gallery-grid className='template-grid' ref={grid}>
            {items.map((item, index) => (
              <TemplateCard
                key={item.templateId}
                index={index}
                item={item}
                current={item === active}
                selectionGroup={
                  item === active && selectionKey ? selectionGroup : undefined
                }
                split={split}
                onSelect={select}
              />
            ))}
          </div>
          {!refreshingCatalog && !catalogRefreshError && <CatalogFooter />}
        </>
      ) : !catalogRefreshError && !refreshingCatalog ? (
        <div className='flex min-h-56 flex-col items-center justify-center gap-3 text-center'>
          <ScanSearch aria-hidden className='size-7 text-muted-foreground' />
          <p role='status' className='text-sm font-medium'>
            {filtered ? '没有符合筛选条件的模板' : '暂时没有可用模板'}
          </p>
          {filtered && (
            <Button variant='outline' size='sm' onClick={clear}>
              清除筛选
            </Button>
          )}
        </div>
      ) : null}
    </GalleryLayout>
  )
}
