import { PageLayout, PageTitle } from '@/components/layout/page-layout'
import { Skeleton } from '@/components/ui/skeleton'
import './gallery.css'

export function ResumeLibrarySkeleton() {
  return (
    <PageLayout
      role='status'
      aria-label='正在加载简历'
      className='h-full min-h-0 gap-0 overflow-hidden pb-3 sm:pb-4'
    >
      <div className='shrink-0 space-y-4 sm:space-y-6 [@media(max-height:500px)]:space-y-1'>
        <header className='flex items-center justify-between'>
          <PageTitle>我的简历</PageTitle>
          <div className='flex items-center gap-2'>
            <Skeleton className='size-9 sm:w-26' />
            <Skeleton className='h-9 w-26' />
          </div>
        </header>
        <LibraryFiltersSkeleton />
      </div>

      <LibraryBodySkeleton />
    </PageLayout>
  )
}

export function LibraryFiltersSkeleton() {
  return (
    <div className='skeleton-group flex flex-col gap-3 sm:flex-row-reverse sm:items-center sm:justify-between [@media(max-height:500px)]:gap-1'>
      <div className='min-w-0 sm:w-60 lg:w-68'>
        <Skeleton className='h-9 w-full' />
      </div>
      <Skeleton className='h-9 w-60 max-w-full shrink-0 sm:w-68' />
    </div>
  )
}

export function LibraryBodySkeleton() {
  return (
    <>
      <div className='resume-library-scroll min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain'>
        <LibraryRowsSkeleton />
      </div>

      <footer
        aria-hidden
        className='shrink-0 border-t pt-3 pb-[env(safe-area-inset-bottom)] [@media(max-height:500px)]:pt-1'
      >
        <div className='flex min-h-8 items-center justify-end gap-2'>
          <Skeleton className='mr-1 h-4 w-40' />
          <Skeleton className='size-8' />
          <Skeleton className='size-8' />
        </div>
      </footer>
    </>
  )
}

export function LibraryRowsSkeleton() {
  return (
    <div role='status' aria-label='正在加载简历列表' className='resume-gallery'>
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className='skeleton-group'>
          <div className='resume-cover bg-muted/80'>
            <Skeleton className='resume-paper aspect-[210/297] rounded-sm bg-white/80 shadow-sm dark:bg-neutral-600' />
          </div>
          <div className='mt-3 flex items-center justify-between'>
            <Skeleton className='h-5 w-2/5' />
            <Skeleton className='h-4 w-8' />
          </div>
          <Skeleton className='mt-2 h-3.5 w-3/5' />
        </div>
      ))}
    </div>
  )
}
