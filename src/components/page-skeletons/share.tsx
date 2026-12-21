import { readingLayout } from '@/features/share/reading-layout'
import { LoadingRegion, PaperSkeleton } from '@/components/loading-skeleton'
import { ChevronDown, FileUser, ListFilter, Plus, Search } from 'lucide-react'
import { PageLayout, PageTitle } from '@/components/layout/page-layout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import {
  SHARE_DETAIL_CLASS,
  SHARE_DIRECTORY_CLASS,
  SHARE_RESULTS_CLASS,
  SHARE_WORKSPACE_CLASS,
} from '@/features/share/const'
import { cn } from '@/lib/utils'

export function ShareDetailSkeleton() {
  return <PaperSkeleton className='rounded-sm shadow-sm' />
}

export function SharePreviewSkeleton() {
  return (
    <div className='px-5'>
      <div className='flex items-center gap-2 py-4 text-[13px]'>
        <FileUser
          className='size-4 shrink-0 text-muted-foreground'
          aria-hidden
        />
        <Skeleton className='h-[1.5em] w-2/5' />
        <span className='ml-auto text-xs text-muted-foreground'>访客预览</span>
      </div>
      <ShareDetailSkeleton />
    </div>
  )
}

export function ShareContentSkeleton() {
  return (
    <div
      role='status'
      aria-label='正在加载分享链接'
      className='skeleton-group divide-y border-y'
    >
      {['first', 'second', 'third'].map((key) => (
        <div key={key} className='@container/links space-y-5 py-5'>
          <div className='flex items-center gap-2 @min-[440px]/links:gap-3'>
            <Skeleton className='size-10 shrink-0 rounded-md @min-[440px]/links:size-12' />
            <div className='flex h-12 flex-1 flex-col justify-center gap-2'>
              <Skeleton className='h-5 w-1/3' />
              <Skeleton className='h-4 w-3/5' />
            </div>
            <Skeleton className='h-8 w-8 @min-[385px]/links:w-24' />
            <Skeleton className='size-8' />
          </div>
          {key === 'first' && (
            <>
              <Skeleton className='h-11 w-full rounded-[10px]' />
              <div className='grid grid-cols-2 gap-4 px-1 @min-[440px]/links:gap-x-8 @min-[440px]/links:px-2'>
                {[1, 2, 3, 4].map((item) => (
                  <div key={item} className='space-y-2'>
                    <Skeleton className='h-4 w-16' />
                    <Skeleton className='h-5 w-2/3' />
                  </div>
                ))}
              </div>
              <Skeleton className='h-5 w-36' />
            </>
          )}
        </div>
      ))}
    </div>
  )
}

export function ShareOverviewSkeleton() {
  return (
    <div
      role='status'
      aria-label='正在加载分享概览'
      className='skeleton-group flex h-5 items-center gap-2 @max-[540px]/workspace:order-last @max-[540px]/workspace:w-full'
    >
      <Skeleton className='h-4 w-16' />
      <Skeleton className='h-4 w-12' />
      <Skeleton className='h-4 w-24' />
    </div>
  )
}

export function SharePageSkeleton() {
  return (
    <PageLayout
      workspace
      className='gap-5 sm:gap-7 [@media(max-height:500px)]:gap-2'
    >
      <header className='flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2'>
        <PageTitle>分享管理</PageTitle>
        <ShareOverviewSkeleton />
        <Button disabled className='ml-auto px-3 sm:px-4'>
          <Plus data-icon='inline-start' />
          新建分享
        </Button>
      </header>
      <section aria-label='分享链接' className={SHARE_WORKSPACE_CLASS}>
        <div className={SHARE_DIRECTORY_CLASS}>
          <div className='@container/filters'>
            <div className='flex flex-wrap gap-2'>
              <div className='relative min-w-0 basis-full @min-[440px]/filters:flex-1'>
                <Search className='absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground' />
                <Input
                  disabled
                  aria-label='搜索分享链接'
                  placeholder='搜索分享链接'
                  className='h-9 rounded-lg pl-9 shadow-none'
                />
              </div>
              {[
                { Icon: ListFilter, label: '全部状态' },
                { Icon: FileUser, label: '全部简历' },
              ].map(({ Icon, label }) => (
                <Button
                  key={label}
                  disabled
                  variant='outline'
                  className={cn(
                    'h-9 min-w-0 flex-1 justify-start gap-1 rounded-lg px-2 text-[13px] font-normal shadow-none @min-[440px]/filters:flex-none',
                    Icon === FileUser && '@min-[440px]/filters:w-28',
                  )}
                >
                  <Icon className='@max-[284px]/filters:hidden' />
                  {label}
                  <ChevronDown className='ml-auto' />
                </Button>
              ))}
            </div>
          </div>
          <div className={SHARE_RESULTS_CLASS}>
            <ShareContentSkeleton />
          </div>
        </div>
        <div className={SHARE_DETAIL_CLASS}>
          <SharePreviewSkeleton />
        </div>
      </section>
    </PageLayout>
  )
}

export function ReadingSkeleton() {
  return (
    <LoadingRegion label='正在加载简历' className='min-h-dvh bg-muted/30'>
      <header className={readingLayout.heading}>
        <div className='skeleton-group min-w-0 flex-1 space-y-1 py-0.5'>
          <Skeleton className='h-5 w-36 max-w-full' />
          <Skeleton className='h-3 w-16' />
        </div>
        <Skeleton className='h-9 w-24' />
        <div className={readingLayout.tools}>
          <div className='skeleton-group flex items-center gap-1 p-1'>
            <Skeleton className='h-8 w-18' />
            <Skeleton className='ml-1 size-3.5' />
            <Skeleton className='h-8 w-20' />
          </div>
        </div>
      </header>
      <div className={readingLayout.body}>
        <PaperSkeleton className='mx-auto max-w-[210mm] shadow-sm' />
      </div>
    </LoadingRegion>
  )
}
