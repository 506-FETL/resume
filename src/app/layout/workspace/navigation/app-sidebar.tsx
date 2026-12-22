import brandIcon from '/favicon.svg?inline'
import { useEffect, type ComponentProps } from 'react'
import { ErrorBoundary } from 'react-error-boundary'
import { usePreloadedComponent } from '@/hooks/loading/use-preloaded-component'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useMobileSidebarOpen,
  useSidebar,
} from '@/components/ui/sidebar'
import { AssistantEntry } from './assistant-entry'
import { Data } from './const'
import { NavOptions } from './nav-options'
import { navUser, preloadNavUser } from '../account/load-nav-user'

function UserEntry() {
  const NavUser = usePreloadedComponent(navUser)

  return NavUser ? <NavUser /> : <Skeleton className='h-12 w-full' />
}

export function AppSidebar({
  onClick,
  ...props
}: ComponentProps<typeof Sidebar>) {
  const openMobile = useMobileSidebarOpen()
  const { isMobile, setOpenMobile } = useSidebar()

  // 手机菜单和抽屉并行准备，不在关闭的侧栏中下载菜单依赖。
  useEffect(() => {
    if (isMobile && openMobile) preloadNavUser()
  }, [isMobile, openMobile])

  return (
    <Sidebar
      collapsible='icon'
      {...props}
      onClick={(event) => {
        onClick?.(event)

        if (
          isMobile &&
          event.target instanceof Element &&
          event.target.closest('a[href]')
        )
          setOpenMobile(false)
      }}
    >
      <SidebarHeader className='h-16 justify-center px-3 group-data-[collapsible=icon]:px-2'>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild className='h-10 gap-2.5 px-2'>
              <a href='/' aria-label='GResume 展示首页'>
                <img src={brandIcon} alt='' className='size-5 shrink-0' />
                <span className='text-lg font-semibold tracking-tight'>
                  GResume
                </span>
              </a>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent className='gap-1'>
        <AssistantEntry />
        <NavOptions options={Data.modules} />
      </SidebarContent>
      <SidebarFooter className='border-t border-sidebar-border/70 p-3 group-data-[collapsible=icon]:p-2'>
        <ErrorBoundary
          fallbackRender={({ resetErrorBoundary }) => (
            <Button variant='outline' onClick={resetErrorBoundary}>
              重试加载账户菜单
            </Button>
          )}
        >
          <UserEntry />
        </ErrorBoundary>
      </SidebarFooter>
    </Sidebar>
  )
}
