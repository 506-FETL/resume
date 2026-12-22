import brandIcon from '/favicon.svg?inline'
import { useLocation } from 'react-router-dom'
import { Skeleton } from '@/components/ui/skeleton'
import {
  editorHeaderLayout,
  editorToolbarContainer,
  EditorToolbarSkeleton,
} from '@/components/page-skeletons/editor-toolbar'
import { useState } from 'react'
import type { ReactNode } from 'react'
import {
  HeaderCrumbs,
  headerRow,
} from '@/components/layout/workspace/header/header-layout'
import { Data } from '@/components/layout/workspace/navigation/const'
import { ArrowRight, MessagesSquare, PanelLeft } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  DASHBOARD_SIDEBAR_WIDTH,
  readSidebarOpen,
  SIDEBAR_WIDTH_ICON,
} from '../sidebar-preference'

export function DashboardOpening({
  children,
  fullBleed = false,
}: {
  children: ReactNode
  fullBleed?: boolean
}) {
  const { pathname } = useLocation()
  const editor = pathname.startsWith('/resume/editor')
  const [sidebarOpen] = useState(readSidebarOpen)

  return (
    <div className='flex h-full min-w-0 bg-background'>
      <div
        className='hidden min-h-0 shrink-0 flex-col border-r border-sidebar-border bg-sidebar md:flex'
        style={{
          width: sidebarOpen ? DASHBOARD_SIDEBAR_WIDTH : SIDEBAR_WIDTH_ICON,
        }}
      >
        <a
          href='/'
          aria-label='GResume 展示首页'
          className={cn(
            'flex h-16 shrink-0 items-center gap-2.5 text-lg font-semibold tracking-tight',
            sidebarOpen ? 'px-5' : 'justify-center',
          )}
        >
          <img src={brandIcon} alt='' className='size-5 shrink-0' />
          {sidebarOpen && 'GResume'}
        </a>
        <div
          aria-hidden
          className={cn(
            'min-h-0 flex-1 overflow-hidden py-2 text-sm text-sidebar-foreground/80',
            sidebarOpen ? 'px-3' : 'px-2',
          )}
        >
          <div
            className={cn(
              'flex items-center gap-2.5 font-medium text-sidebar-foreground',
              sidebarOpen ? 'h-10 px-2.5' : 'size-8 justify-center',
            )}
          >
            <MessagesSquare className='size-4' />
            {sidebarOpen && (
              <>
                AI 助手{' '}
                <ArrowRight className='ml-auto size-4 text-muted-foreground' />
              </>
            )}
          </div>
          <div className='mt-5 grid gap-1'>
            {Data.modules.map(({ url, icon: Icon, title }) => (
              <div
                key={url}
                className={cn(
                  'flex items-center gap-3 rounded-md',
                  sidebarOpen ? 'h-9 px-3' : 'size-8 justify-center',
                  (pathname === url || pathname.startsWith(url + '/')) &&
                    'bg-sidebar-accent font-medium text-sidebar-foreground',
                )}
              >
                <Icon className='size-4' />
                {sidebarOpen && title}
              </div>
            ))}
          </div>
        </div>
        <div
          className={cn(
            'shrink-0 border-t border-sidebar-border/70',
            sidebarOpen ? 'p-3' : 'p-2',
          )}
        >
          <Skeleton className={sidebarOpen ? 'h-12 w-full' : 'size-8'} />
        </div>
      </div>
      <main className='flex min-w-0 flex-1 flex-col'>
        {!fullBleed &&
          (editor ? (
            <div className='flex min-h-14 shrink-0 items-center border-b border-border/70 p-2'>
              <div className={editorHeaderLayout}>
                <Skeleton className='size-7' />
                <div className={editorToolbarContainer}>
                  <EditorToolbarSkeleton />
                </div>
                <Skeleton className='ml-auto size-9' />
              </div>
            </div>
          ) : (
            <div
              className='flex min-h-14 shrink-0 items-center border-b border-border/70 p-2'
              aria-hidden
            >
              <div className={headerRow}>
                <span className='-ml-1 grid size-7 shrink-0 place-items-center'>
                  <PanelLeft className='size-4' />
                </span>
                <span className='mx-2 h-4 w-px shrink-0 bg-border' />
                <HeaderCrumbs pending />
                <div className='skeleton-group ml-auto flex shrink-0 items-center gap-2'>
                  <Skeleton className='h-4 w-10' />
                  <Skeleton className='size-9 rounded-full' />
                </div>
              </div>
            </div>
          ))}
        <div
          data-opening-scroll
          className={
            fullBleed
              ? 'min-h-0 flex-1 overflow-hidden'
              : cn(
                  'min-h-0 flex-1 overflow-y-auto overflow-x-clip [scrollbar-gutter:stable]',
                  editor && 'p-4',
                )
          }
        >
          {children}
        </div>
      </main>
    </div>
  )
}
