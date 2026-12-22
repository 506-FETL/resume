import { PageHeader, PageLayout } from '@/components/layout/page-layout'
import { LoadingRegion } from '@/components/loading-skeleton'
import { Skeleton } from '@/components/ui/skeleton'

export function ChangelogPageSkeleton() {
  return (
    <PageLayout>
      <PageHeader title='更新日志' />
      <LoadingRegion label='正在加载更新日志'>
        {[0, 1].map((index) => (
          <div
            key={index}
            className='skeleton-group flex flex-col gap-y-3 pb-10 md:flex-row'
          >
            <div className='flex items-center gap-3 md:block md:w-36 md:shrink-0'>
              <Skeleton className='h-5 w-28 md:mb-2' />
              <Skeleton className='h-4 w-8' />
            </div>
            <div className='relative min-w-0 flex-1 md:pl-7'>
              <div className='absolute top-2 left-0 hidden h-full w-px bg-border md:block'>
                <div className='size-2 -translate-x-1/2 rounded-full bg-muted-foreground' />
              </div>
              <Skeleton className='h-7 w-48 max-w-full' />
              <Skeleton className='mt-2 h-4 w-40' />
              {index === 0 && (
                <div className='@container mt-5'>
                  <Skeleton className='h-80 w-full rounded-[14px] @min-[600px]:h-[33cqi]' />
                  <div className='mt-8 grid gap-8 @min-[600px]:grid-cols-2'>
                    {[0, 1, 2, 3].map((item) => (
                      <div key={item} className='space-y-3'>
                        <Skeleton className='h-6 w-40' />
                        <ul className='list-disc space-y-2 ps-[1.625em] marker:text-muted-foreground/30'>
                          {['w-full', 'w-4/5', 'w-5/6'].map((width) => (
                            <li key={width} className='ps-[0.375em] leading-7'>
                              <Skeleton
                                className={`inline-block h-4 align-middle ${width}`}
                              />
                            </li>
                          ))}
                        </ul>
                        <Skeleton className='h-4 w-28' />
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {index !== 0 && (
                <div className='mt-5 space-y-3 py-1.5'>
                  {Array.from({ length: 8 }, (_, line) => (
                    <Skeleton key={line} className='h-4 w-full last:w-3/4' />
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
      </LoadingRegion>
    </PageLayout>
  )
}
