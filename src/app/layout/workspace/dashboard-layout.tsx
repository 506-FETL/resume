import type React from 'react'
import { AnimatePresence } from 'motion/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { useCallback, useState } from 'react'
import { PresencePage } from '@/components/motion/presence-item'
import { Data } from '@/app/layout/workspace/navigation/const'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { DURATION, EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui/skeleton'
import {
  EditorToolbarSkeleton,
  editorToolbarContainer,
} from '@/app/page-skeletons/editor-toolbar'
import { HeaderCrumbs } from './header/header-layout'
import type { dashboardShell } from './load-dashboard-shell'
import {
  DASHBOARD_SIDEBAR_WIDTH,
  readSidebarOpen,
  SIDEBAR_WIDTH_ICON,
} from '../sidebar-preference'

interface DashboardLayoutProps {
  shell: typeof dashboardShell.ready
  children: React.ReactNode
  routeKey: string
  fullBleed?: boolean
}

export function DashboardLayout({
  shell,
  children,
  routeKey,
  fullBleed = false,
}: DashboardLayoutProps) {
  const reduceMotion = useReducedMotion()

  const path = routeKey.replace(/\/$/, '')
  const editor = path === '/resume/editor'

  const sidebarPage =
    path === '/assistant' || Data.modules.some(({ url }) => url === path)

  const usesPageLayout =
    sidebarPage ||
    [
      '/profile',
      '/changelog',
      '/login',
      '/sign-up',
      '/forgot-password',
      '/reset-password',
    ].includes(path)

  const [sidebarOpen, setSidebarOpen] = useState(readSidebarOpen)

  const changeSidebar = useCallback((open: boolean) => {
    setSidebarOpen(open)

    try {
      localStorage.setItem('sidebarOpen', String(open))
    } catch {
      // 禁用本地存储时仍保留当前窗口的选择。
    }
  }, [])

  return (
    <SidebarProvider
      className='h-full min-h-0 overflow-hidden'
      style={
        { '--sidebar-width': DASHBOARD_SIDEBAR_WIDTH } as React.CSSProperties
      }
      open={sidebarOpen}
      onOpenChange={changeSidebar}
    >
      {shell ? (
        <shell.Navigation variant='sidebar' />
      ) : (
        <div
          aria-hidden
          className='hidden shrink-0 border-r border-sidebar-border bg-sidebar md:block'
          style={{
            width: sidebarOpen ? DASHBOARD_SIDEBAR_WIDTH : SIDEBAR_WIDTH_ICON,
          }}
        />
      )}
      <SidebarInset className='min-h-0 overflow-hidden'>
        {!fullBleed && (
          <header
            className={cn(
              'sticky top-0 z-1 flex min-h-14 shrink-0 items-center border-b border-border/70 bg-background p-2',
              !sidebarOpen && (editor ? 'md:h-auto' : 'md:h-(--header-height)'),
            )}
          >
            {shell ? (
              <shell.Header />
            ) : (
              <>
                <Skeleton className='mx-2 size-7 shrink-0' />
                {editor ? (
                  <div className={editorToolbarContainer}>
                    <EditorToolbarSkeleton />
                  </div>
                ) : (
                  <HeaderCrumbs />
                )}
                <Skeleton className='ml-auto size-9 shrink-0 rounded-full' />
              </>
            )}
          </header>
        )}
        <div
          tabIndex={-1}
          aria-label='页面内容'
          role='region'
          className='relative isolate min-h-0 min-w-0 flex-1 overflow-hidden outline-none'
          style={
            usesPageLayout || fullBleed
              ? {
                  fontFamily:
                    '"Inter Variable", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif',
                }
              : undefined
          }
        >
          <AnimatePresence
            mode={sidebarPage || editor ? 'sync' : 'wait'}
            initial={false}
          >
            <PresencePage
              key={routeKey}
              data-route-viewport
              initial={reduceMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{
                opacity: 0,
                transition: {
                  duration: reduceMotion ? 0 : DURATION.fast,
                  ease: EASE.in,
                },
              }}
              transition={{
                duration: reduceMotion ? 0 : DURATION.base,
                ease: EASE.out,
              }}
              className={cn(
                'absolute inset-0 z-1 bg-background [&[inert]]:z-0 motion-reduce:opacity-100! motion-reduce:[&[inert]]:hidden',
                fullBleed
                  ? 'overflow-hidden'
                  : 'overflow-y-auto overflow-x-clip [scrollbar-gutter:stable]',
                !fullBleed && !usesPageLayout && 'p-4',
              )}
            >
              {/* 页内列表和表单只处理自己的进出，由外层独立完成路由退场。 */}
              <AnimatePresence initial={false}>{children}</AnimatePresence>
            </PresencePage>
          </AnimatePresence>
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}
