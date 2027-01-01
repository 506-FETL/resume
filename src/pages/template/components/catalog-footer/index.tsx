import type { useCatalog } from '@/modules/template/store/catalog'
import { Spinner } from '@/components/ui/spinner'
import { useEffect } from 'react'
import AnimatedContent from '@/components/motion/animated-content'
import { Button } from '@/components/ui/button'
import { TEMPLATE_LOAD_MORE_ROOT_MARGIN } from '../../const'
import { useTemplateIntersection } from '@/modules/template/flows/catalog/hooks/use-template-intersection'

export default function CatalogFooter({
  catalog,
}: {
  catalog: ReturnType<typeof useCatalog>
}) {
  const { items, nextOffset, loadingMore, loadMoreError, loadMore } = catalog

  const { ref, inRange } = useTemplateIntersection(
    TEMPLATE_LOAD_MORE_ROOT_MARGIN,
  )

  useEffect(() => {
    if (inRange && nextOffset !== null && !loadingMore && !loadMoreError)
      loadMore()
  }, [inRange, nextOffset, loadingMore, loadMoreError, loadMore])

  const status = loadMoreError
    ? 'error'
    : loadingMore
      ? 'loading'
      : nextOffset === null
        ? 'end'
        : 'more'

  return (
    <div
      ref={ref}
      data-template-feed-footer
      data-state={status}
      className='min-h-16 py-4 text-center'
    >
      <AnimatedContent animationKey={status}>
        {status === 'end' ? (
          <p role='status' className='text-xs text-muted-foreground'>
            共 {items.length} 套模板
          </p>
        ) : (
          <div className='flex flex-col items-center gap-2'>
            {loadMoreError && (
              <p role='alert' className='text-sm text-destructive'>
                后续模板加载失败，请重试
              </p>
            )}
            <Button
              variant='outline'
              disabled={loadingMore}
              onClick={() => loadMore()}
            >
              {loadingMore && (
                <Spinner className='size-4' aria-label='正在加载更多模板' />
              )}
              {loadMoreError ? '重试加载更多' : '加载更多模板'}
            </Button>
          </div>
        )}
      </AnimatedContent>
    </div>
  )
}
