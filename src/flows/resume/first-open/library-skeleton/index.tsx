import { PageLayout } from '@/components/layout/page-layout'
import { Skeleton } from '@/components/ui/skeleton'
import { LayoutTemplate, ListChecks, Plus } from 'lucide-react'
import { LibraryHeading } from '@/flows/resume/first-open/library-heading'
import { cn } from '@/lib/utils'
import {
  libraryLayout,
  libraryFilters,
} from '@/flows/resume/first-open/library-layout'
import { Button } from '@/components/ui/button'
import { PaperSkeleton } from '@/components/loading-skeleton'
import './gallery.css'

export function ResumeLibrarySkeleton() {
  return (
    <PageLayout
      role='status'
      aria-label='正在加载简历'
      className={libraryLayout.page}
    >
      <div className={libraryLayout.top}>
        <div className={libraryLayout.header}>
          <LibraryHeading>
            <Button
              disabled
              variant='outline'
              className='max-sm:size-9 max-[360px]:size-8! sm:px-3'
            >
              <LayoutTemplate />
              <span className='max-sm:sr-only'>浏览模板</span>
            </Button>
            <Button disabled className='max-[360px]:px-1.5 sm:px-4'>
              <Plus />
              创建简历
            </Button>
          </LibraryHeading>
        </div>
        <LibraryFiltersSkeleton />
      </div>

      <LibraryBodySkeleton />
    </PageLayout>
  )
}

export function LibraryFiltersSkeleton() {
  return (
    <div className={libraryLayout.filters} aria-hidden>
      <div className={libraryLayout.tools}>
        <div className={libraryLayout.search}>
          <Skeleton className='h-9 w-full rounded-lg' />
        </div>
        <Button disabled variant='outline' className={libraryLayout.select}>
          <ListChecks />
          多选
        </Button>
      </div>
      <div className='flex min-w-0 items-center gap-2 sm:shrink-0'>
        <div className='flex h-9 min-w-0 items-center gap-1 rounded-lg bg-muted/70 p-1'>
          {libraryFilters.map(([value, label]) => (
            <div
              key={value}
              className={cn(
                'flex items-center gap-1.5 rounded-md px-2 py-1 text-[13px] font-medium whitespace-nowrap sm:px-3 sm:text-sm',
                value === 'all'
                  ? 'bg-background shadow-sm'
                  : 'text-muted-foreground',
              )}
            >
              {label}
              <Skeleton className='h-3 w-2 bg-muted-foreground/20' />
            </div>
          ))}
        </div>
        <div className='size-4 shrink-0' />
      </div>
    </div>
  )
}

export function LibraryBodySkeleton({
  pageCount,
}: {
  pageCount?: number | null
}) {
  return (
    <>
      <div className={libraryLayout.results}>
        <LibraryRowsSkeleton />
      </div>

      {pageCount && pageCount > 1 ? (
        <footer
          aria-hidden
          className='shrink-0 border-t pt-3 pb-[env(safe-area-inset-bottom)] [@media(max-height:500px)]:pt-1'
        >
          <div className='skeleton-group flex min-h-8 items-center justify-end gap-2'>
            <Skeleton className='mr-1 h-4 w-40' />
            <Skeleton className='size-8' />
            <Skeleton className='size-8' />
          </div>
        </footer>
      ) : null}
    </>
  )
}

export function LibraryRowsSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div role='status' aria-label='正在加载简历列表' className='resume-gallery'>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className='skeleton-group @container/card min-w-0'>
          <div className='resume-cover bg-muted/80'>
            <div className='resume-paper'>
              <PaperSkeleton compact className='rounded-sm shadow-sm' />
            </div>
          </div>
          <div className='mt-2 flex h-6 items-center gap-2 @xs/card:mt-3'>
            <Skeleton className='mr-auto h-4 w-2/5' />
            <Skeleton className='hidden size-4 @xs/card:block' />
            <Skeleton className='size-4' />
          </div>
          <div className='mt-0.5 flex h-5 items-center gap-2 @xs/card:mt-1'>
            <Skeleton className='h-3 w-1/4' />
            <Skeleton className='h-3 w-1/3' />
          </div>
        </div>
      ))}
    </div>
  )
}
