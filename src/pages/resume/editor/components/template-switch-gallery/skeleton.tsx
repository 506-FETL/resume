import { PaperSkeleton } from '@/components/loading-skeleton'
import { Skeleton } from '@/components/ui/skeleton'

export const galleryGrid =
  'flex gap-2 min-[560px]:grid min-[560px]:grid-cols-2 lg:grid-cols-3 md:gap-3'

export function TemplateGridSkeleton() {
  return (
    <div className={galleryGrid} aria-hidden>
      {Array.from({ length: 8 }, (_, index) => (
        <div
          key={index}
          className='skeleton-group min-w-0 shrink-0 overflow-hidden rounded-xl border max-[560px]:w-[92px]'
        >
          <div className='bg-muted/65 p-1 md:p-2.5'>
            <div className='overflow-hidden rounded-sm max-[560px]:h-[72px] min-[560px]:aspect-[210/297]'>
              <PaperSkeleton compact />
            </div>
          </div>
          <div className='px-1.5 py-1 md:px-2.5 md:py-2'>
            <div className='flex h-5 items-center'>
              <Skeleton className='h-3 w-2/3 max-[560px]:mx-auto' />
            </div>
            <div className='mt-0.5 flex h-4 items-center max-[560px]:hidden'>
              <Skeleton className='h-3 w-1/2' />
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}
