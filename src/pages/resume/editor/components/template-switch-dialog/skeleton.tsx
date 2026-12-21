import { LoadingRegion, PaperSkeleton } from '@/components/loading-skeleton'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { TemplateGridSkeleton } from '../template-switch-gallery/skeleton'
import { switchLayout } from './layout'

export function TemplateSwitchSkeleton() {
  return (
    <LoadingRegion label='正在加载模板选择' className={switchLayout.body}>
      <div className={switchLayout.gallery}>
        <div className={cn(switchLayout.filters, 'skeleton-group')}>
          <Skeleton className='mr-auto hidden h-4 w-20 lg:block' />
          <Skeleton className='h-9 flex-1 rounded-lg lg:w-32 lg:flex-none' />
          <Skeleton className='h-9 flex-1 rounded-lg lg:w-32 lg:flex-none' />
        </div>
        <div className={cn(switchLayout.items, 'overflow-hidden')}>
          <TemplateGridSkeleton />
        </div>
      </div>
      <div className={switchLayout.preview}>
        <div className={cn(switchLayout.title, 'skeleton-group')}>
          <Skeleton className='h-4 w-24' />
          <Skeleton className='h-3 w-12' />
          <Skeleton className='ml-auto h-8 w-20' />
        </div>
        <div className={cn(switchLayout.viewport, 'overflow-hidden')}>
          <PaperSkeleton
            className={cn('mx-auto rounded-sm shadow-sm', switchLayout.fit)}
          />
        </div>
      </div>
      <div className={cn(switchLayout.footer, 'skeleton-group')}>
        <Skeleton className='h-10 w-20 max-[560px]:flex-1' />
        <Skeleton className='h-10 min-w-32 max-[560px]:flex-[2]' />
      </div>
    </LoadingRegion>
  )
}
