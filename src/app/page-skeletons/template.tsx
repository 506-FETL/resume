import { LoadingRegion, PaperSkeleton } from '@/components/loading-skeleton'
import { Skeleton } from '@/components/ui/skeleton'
import GalleryLayout from '@/modules/template/flows/catalog/components/gallery-layout'

export function TemplateFilterSkeleton() {
  return (
    <LoadingRegion
      label='正在加载筛选选项'
      className='flex h-9 w-71 max-w-full items-center justify-between gap-4'
    >
      <div className='skeleton-group flex min-w-0 flex-1 gap-2'>
        <Skeleton className='h-8 flex-1 rounded-full' />
        <Skeleton className='h-8 flex-1 rounded-full' />
        <Skeleton className='h-8 flex-1 rounded-full' />
      </div>
      <Skeleton className='h-9 w-24' />
    </LoadingRegion>
  )
}

export function TemplateGridSkeleton() {
  return (
    <LoadingRegion label='正在加载模板列表' className='template-grid'>
      {Array.from({ length: 12 }, (_, index) => (
        <div key={index} className='skeleton-group' aria-hidden>
          <div className='template-frame'>
            <div className='template-sheet'>
              <PaperSkeleton compact />
            </div>
          </div>
          <div className='mt-2.5 flex h-5 items-center justify-between'>
            <Skeleton className='h-3 w-2/5' />
            <Skeleton className='h-3 w-1/6' />
          </div>
        </div>
      ))}
    </LoadingRegion>
  )
}

export function TemplateProofSkeleton() {
  return (
    <>
      <div className='flex h-16 shrink-0 items-center justify-between px-5 xl:h-[4.75rem] xl:px-6'>
        <Skeleton className='h-5 w-28' />
        <Skeleton className='h-6 w-24' />
      </div>
      <div className='template-desk'>
        <div className='template-desk-paper'>
          <PaperSkeleton />
        </div>
      </div>
      <div className='flex min-h-20 shrink-0 items-center justify-between gap-4 px-5 py-4 xl:px-6'>
        <Skeleton className='h-4 w-3/5' />
        <Skeleton className='h-9 w-28' />
      </div>
    </>
  )
}

export function TemplatePageSkeleton() {
  return (
    <GalleryLayout
      filters={<TemplateFilterSkeleton />}
      preview={<TemplateProofSkeleton />}
    >
      <TemplateGridSkeleton />
    </GalleryLayout>
  )
}
