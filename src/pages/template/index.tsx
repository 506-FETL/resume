import { ScanSearch } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { useDelayedBusy } from '@/hooks/use-delayed-busy'
import { selectTemplateGallery } from '@/routes/template'
import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useShallow } from 'zustand/react/shallow'
import { PageHeader, PageLayout } from '@/components/layout/page-layout'
import { PresenceDiv } from '@/components/motion/presence-item'
import TemplateResourceStatus from '@/components/resume/template-resource-status'
import { Button } from '@/components/ui/button'
import { DURATION, EASE, SPRING, staggerDelay } from '@/lib/motion'
import { CATALOG_PAGE_SIZE } from '@/lib/resume-template/source/types'
import { useTemplateGalleryCatalog } from '@/store/resume-template/gallery-catalog'
import CatalogFooter from './components/catalog-footer'
import CatalogSkeleton from '@/features/template-catalog/components/catalog-skeleton'
import PreviewDialog from './components/preview-dialog'
import TemplateCard from './components/template-card'
import TemplateFilters from './components/template-filters'
import { useTemplatePageStore } from './store.ts'
import { Badge } from '@/components/ui/badge.tsx'

export default function Template() {
  const catalog = useTemplateGalleryCatalog((state) => state.catalog)

  const { styleFilter, layoutFilter, resetFilters } = useTemplatePageStore(
    useShallow((state) => ({
      styleFilter: state.styleFilter,
      layoutFilter: state.layoutFilter,
      resetFilters: state.resetFilters,
    })),
  )

  const filtered = Boolean(styleFilter || layoutFilter)
  const items = catalog.status === 'ready' ? catalog.data : []

  const { nextOffset, refreshingCatalog, catalogRefreshError } =
    useTemplateGalleryCatalog(
      useShallow((state) => ({
        nextOffset: state.nextOffset,
        refreshingCatalog: state.refreshingCatalog,
        catalogRefreshError: state.catalogRefreshError,
      })),
    )

  const showRefreshing = useDelayedBusy(refreshingCatalog)

  const load = useTemplateGalleryCatalog((state) => state.loadCatalog)
  const reduceMotion = useReducedMotion()
  const [params, setParams] = useSearchParams()

  useEffect(() => {
    selectTemplateGallery(true)
  }, [])

  useEffect(() => {
    if (params.size) {
      setParams({}, { replace: true })
    }
  }, [params, setParams])

  return (
    <PageLayout>
      <PageHeader title='简历模板' />
      <div className='grid min-w-0 items-start gap-6 lg:grid-cols-[11rem_minmax(0,1fr)]'>
        <TemplateFilters />
        <div className='min-w-0'>
          {catalog.status === 'ready' ? (
            <div className='min-w-0'>
              <section aria-label='模板列表' className='min-w-0 space-y-4'>
                <div className='flex min-h-9 flex-wrap items-center justify-between gap-2'>
                  <h2 className='flex items-center gap-2 text-sm font-medium'>
                    {filtered ? '筛选结果' : '全部模板'}
                    <Badge variant='secondary'>
                      {nextOffset !== null ? `${items.length}+` : items.length}
                    </Badge>
                  </h2>
                  <span role='status' className='sr-only'>
                    {refreshingCatalog ? '正在更新筛选结果' : ''}
                  </span>
                  {showRefreshing && (
                    <span aria-hidden className='text-xs text-muted-foreground'>
                      正在更新筛选结果…
                    </span>
                  )}
                  {catalogRefreshError && (
                    <div
                      role='alert'
                      className='flex items-center gap-2 text-xs text-destructive'
                    >
                      筛选结果加载失败，当前保留上次结果
                      <Button
                        variant='outline'
                        size='sm'
                        onClick={() =>
                          load(
                            { style: styleFilter, layout: layoutFilter },
                            true,
                          )
                        }
                      >
                        重试
                      </Button>
                    </div>
                  )}
                </div>
                <div
                  data-template-gallery-grid
                  className='grid grid-cols-[repeat(auto-fill,minmax(min(100%,15.5rem),1fr))] gap-5'
                >
                  <AnimatePresence initial={false} mode='popLayout'>
                    {items.map((item, index) => (
                      <PresenceDiv
                        key={item.templateId}
                        className='min-w-0'
                        layout={reduceMotion ? false : 'position'}
                        layoutDependency={index}
                        initial={{
                          opacity: reduceMotion ? 1 : 0,
                          y: reduceMotion ? 0 : 8,
                        }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{
                          opacity: 0,
                          y: reduceMotion ? 0 : -4,
                          transition: {
                            duration: reduceMotion ? 0 : DURATION.fast,
                            ease: EASE.in,
                          },
                        }}
                        transition={{
                          duration: reduceMotion ? 0 : DURATION.base,
                          ease: EASE.out,
                          delay: reduceMotion
                            ? 0
                            : staggerDelay(
                                Math.min(index % CATALOG_PAGE_SIZE, 8),
                              ),
                          layout: reduceMotion
                            ? { duration: 0 }
                            : SPRING.layout,
                        }}
                      >
                        <TemplateCard item={item} />
                      </PresenceDiv>
                    ))}
                    {!items.length &&
                      !catalogRefreshError &&
                      !refreshingCatalog && (
                        <PresenceDiv
                          key='empty'
                          className='col-span-full flex min-h-72 flex-col items-center justify-center gap-3 text-center'
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{
                            duration: reduceMotion ? 0 : DURATION.base,
                          }}
                        >
                          <ScanSearch
                            aria-hidden
                            className='size-7 text-muted-foreground'
                          />
                          <p className='text-sm font-medium'>
                            {filtered
                              ? '没有符合筛选条件的模板'
                              : '暂时没有可用模板'}
                          </p>
                          {filtered && (
                            <Button
                              variant='outline'
                              size='sm'
                              onClick={resetFilters}
                              className='motion-reduce:transform-none'
                              style={{
                                transitionDuration: reduceMotion
                                  ? '0s'
                                  : `${DURATION.base}s`,
                              }}
                            >
                              清除筛选
                            </Button>
                          )}
                        </PresenceDiv>
                      )}
                  </AnimatePresence>
                </div>
                {items.length > 0 &&
                  !refreshingCatalog &&
                  !catalogRefreshError && <CatalogFooter />}
              </section>
            </div>
          ) : catalog.status !== 'error' ? (
            <section aria-label='模板列表' className='space-y-4'>
              <h2 className='flex min-h-9 items-center text-sm font-medium'>
                {filtered ? '筛选结果' : '全部模板'}
              </h2>
              <CatalogSkeleton />
            </section>
          ) : (
            <TemplateResourceStatus
              error={
                catalog.status === 'error' ? catalog.error.message : undefined
              }
              onRetry={() => {
                load({ style: styleFilter, layout: layoutFilter }, true)
              }}
            />
          )}
        </div>
      </div>
      <PreviewDialog />
    </PageLayout>
  )
}
