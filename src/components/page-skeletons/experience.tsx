import { useId } from 'react'
import { ArrowLeft } from 'lucide-react'
import { PageLayout } from '@/components/layout/page-layout'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  LibraryHeader,
  LibraryTools,
} from '@/features/experience-sources/library-controls'
import { SourceDetailSkeleton } from '@/features/experience-sources/original-preview/placeholder'
import {
  EXPERIENCE_MONTH_CLASS,
  EXPERIENCE_GRID_CLASS,
  EXPERIENCE_HEADER_CLASS,
  EXPERIENCE_LIBRARY_CLASS,
} from '@/features/experience-sources/appearance'

export function ExperienceReadingSkeleton({
  search,
  blockId,
}: {
  search: string
  blockId?: string
}) {
  const params = new URLSearchParams(search)

  const kind = blockId
    ? 'text'
    : params.get('sheet')
      ? 'spreadsheet'
      : Number(params.get('page')) > 0
        ? 'pdf'
        : 'file'

  return (
    <PageLayout
      workspace
      className='gap-3 sm:gap-4'
      aria-busy='true'
      aria-label='正在打开资料原文'
    >
      <div className='relative flex min-h-0 flex-1 flex-col gap-3 sm:gap-4'>
        <Button
          className='absolute top-1 left-0'
          variant='ghost'
          aria-label='返回资料库'
          size='icon'
          disabled
        >
          <ArrowLeft />
        </Button>
        <SourceDetailSkeleton kind={kind} />
      </div>
    </PageLayout>
  )
}

export function ExperienceRowsSkeleton({
  view = 'list',
}: {
  view?: 'grid' | 'list'
}) {
  return (
    <div
      aria-label='正在读取资料'
      className={'skeleton-group ' + EXPERIENCE_MONTH_CLASS}
    >
      <div className='flex h-10 items-center gap-3 @min-[800px]/workspace:h-16'>
        <Skeleton className='size-6 rounded-md @min-[800px]/workspace:size-9' />
        <Skeleton className='h-4 w-20 @min-[800px]/workspace:w-12' />
      </div>
      <div
        className={
          view === 'grid' ? EXPERIENCE_GRID_CLASS : 'divide-y divide-border/50'
        }
      >
        {Array.from({ length: 10 }, (_, index) => (
          <div
            key={index}
            aria-hidden
            className={
              view === 'grid'
                ? 'flex min-h-[98px] items-center gap-3 rounded-xl border pl-3.5 pr-1.5'
                : 'flex h-16 items-center gap-3 pl-0.5 pr-1.5 @min-[600px]/workspace:gap-4 @min-[600px]/workspace:pl-3'
            }
          >
            <Skeleton className='h-10 w-9 rounded-md' />
            <div className='flex-1 space-y-1.5'>
              <Skeleton className='h-4 w-2/3 max-w-52' />
              <Skeleton
                className={
                  view === 'grid'
                    ? 'h-3 w-20'
                    : 'h-3 w-20 @min-[600px]/workspace:hidden'
                }
              />
            </div>
            {view === 'list' && (
              <div className='hidden w-24 @min-[800px]/workspace:block'>
                <Skeleton className='h-3 w-12' />
              </div>
            )}
            {view === 'list' && (
              <Skeleton className='hidden h-3 w-24 @min-[600px]/workspace:block' />
            )}
            <div className='grid size-9 shrink-0 place-items-center'>
              <Skeleton className='size-4' />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export function ExperiencePageSkeleton() {
  const resultsId = useId()

  return (
    <PageLayout workspace aria-busy='true'>
      <div className={EXPERIENCE_LIBRARY_CLASS}>
        <div className={EXPERIENCE_HEADER_CLASS}>
          <LibraryHeader />
          <LibraryTools resultsId={resultsId} />
        </div>
        <div
          id={resultsId}
          className='min-h-0 flex-1 overflow-hidden px-0.5 [scrollbar-gutter:stable]'
        >
          <ExperienceRowsSkeleton />
        </div>
      </div>
    </PageLayout>
  )
}
