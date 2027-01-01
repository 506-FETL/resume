import type { ReactNode, MouseEventHandler } from 'react'
import { ChevronRight, Plus } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { PageTitle } from '@/components/layout/page-layout'
import { Button } from '@/components/ui/button'
import './style.css'

export function DashboardLayout({
  recent,
  agenda,
  overview,
  charts,
  events,
}: {
  recent: ReactNode
  agenda?: ReactNode
  overview?: ReactNode
  charts?: ReactNode
  events?: ReactNode
}) {
  return (
    <div className='workspace-home min-w-0'>
      <div className={agenda ? 'workspace-panes' : 'min-w-0'}>
        <div className='flex min-w-0 flex-col gap-4'>{recent}</div>
        {agenda && <div className='flex min-w-0 flex-col gap-5'>{agenda}</div>}
      </div>
      {overview}
      {charts && (
        <div className='workspace-panes'>
          <div className='workspace-charts min-w-0'>{charts}</div>
          <div className='min-w-0'>{events}</div>
        </div>
      )}
    </div>
  )
}

export function RecentHeading({
  total,
  onCreate,
}: {
  total?: number
  onCreate?: MouseEventHandler<HTMLButtonElement>
}) {
  const navigate = useNavigate()

  return (
    <div className='flex flex-wrap items-center gap-1 sm:gap-2'>
      <PageTitle className='text-[1.375rem] sm:text-[1.75rem]'>
        最近简历
      </PageTitle>
      <Button
        size='sm'
        variant='ghost'
        className='gap-0 px-1 text-xs text-muted-foreground sm:text-sm'
        aria-label='查看全部简历'
        onClick={() => navigate('/resume')}
      >
        {total === undefined ? '全部简历' : `全部 ${total} 份`}
        <ChevronRight className='size-3.5' aria-hidden />
      </Button>
      <Button
        data-create-entry='choose'
        disabled={!onCreate}
        onClick={onCreate}
        className='ml-auto gap-1 px-2 text-[13px] sm:px-3 sm:text-sm'
      >
        <Plus aria-hidden />
        创建简历
      </Button>
    </div>
  )
}

export function TodayHeading() {
  const now = new Date()

  return (
    <div className='flex min-h-9 items-center justify-between gap-2'>
      <h2 className='text-lg font-semibold'>今日待办</h2>
      <time className='text-xs text-muted-foreground tabular-nums sm:text-[13px]'>
        {now.toLocaleDateString('zh-CN', {
          month: 'long',
          day: 'numeric',
          weekday: 'long',
        })}
      </time>
    </div>
  )
}

export function QuickLinks({ children }: { children: ReactNode }) {
  return (
    <nav
      aria-label='快捷操作'
      className='mt-4 grid grid-cols-2 gap-x-2 gap-y-1 border-t pt-3'
    >
      {children}
    </nav>
  )
}
