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
  return (
    <Skeleton className='aspect-[210/297] w-full rounded-sm bg-background/90 shadow-sm' />
  )
}

export function ShareContentSkeleton() {
  return (
    <div
      role='status'
      aria-label='正在加载分享链接'
      className='divide-y border-y'
    >
      {['first', 'second', 'third'].map((key) => (
        <div key={key} className='space-y-5 py-5'>
          <div className='flex items-center gap-3'>
            <Skeleton className='size-10 rounded-lg' />
            <div className='flex-1 space-y-2'>
              <Skeleton className='h-5 w-1/3' />
              <Skeleton className='h-4 w-3/5' />
            </div>
            <Skeleton className='h-8 w-20' />
          </div>
          {key === 'first' && (
            <>
              <Skeleton className='h-11 w-full rounded-[10px]' />
              <div className='grid grid-cols-2 gap-4'>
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
      className='flex items-center gap-3 @max-[640px]/workspace:order-last @max-[640px]/workspace:w-full'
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
                  className='h-9 min-w-0 flex-1 justify-start gap-1 rounded-lg px-2 text-[13px] shadow-none @min-[440px]/filters:flex-none'
                >
                  <Icon />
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
        <div className={cn(SHARE_DETAIL_CLASS, 'px-5 pt-14')}>
          <ShareDetailSkeleton />
        </div>
      </section>
    </PageLayout>
  )
}
