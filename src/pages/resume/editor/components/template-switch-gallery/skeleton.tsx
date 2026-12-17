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
          className='min-w-0 shrink-0 overflow-hidden rounded-xl border bg-muted/60 p-1 max-[560px]:w-[92px] md:p-2.5'
        >
          <div className='overflow-hidden rounded-sm max-[560px]:h-[72px]'>
            <PaperSkeleton compact />
          </div>
          <Skeleton className='mt-2 h-3 w-2/3 md:mt-4' />
          <Skeleton className='mt-2 h-3 w-1/2 max-[560px]:hidden' />
        </div>
      ))}
    </div>
  )
}
