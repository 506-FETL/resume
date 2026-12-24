// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import type { PropsWithChildren } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarTrigger,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupLabel,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarRail,
  SidebarSeparator,
  SidebarInset,
  SidebarInput,
} from '../sidebar'

const mobile = vi.hoisted(() => vi.fn(() => false))

const load = vi.hoisted(() =>
  vi.fn(async () => ({
    default: ({ children, side }: PropsWithChildren<{ side: string }>) => (
      <aside aria-label={side}>{children}</aside>
    ),
  })),
)

vi.mock('@/hooks/viewport/use-mobile', () => ({ useIsMobile: mobile }))

vi.mock('@/components/ui/sidebar/mobile-sidebar/load', () => ({
  mobileNavigation: { load },
}))

afterEach(() => {
  mobile.mockReturnValue(false)
  document.cookie = 'sidebar_state=;path=/;max-age=0'
})

it('桌面切换图标侧栏并记住展开状态，菜单保留当前项和操作入口', () => {
  const action = vi.fn()

  const { container } = render(
    <SidebarProvider>
      <SidebarTrigger />
      <Sidebar collapsible='icon' variant='inset' side='right'>
        <SidebarHeader>
          <SidebarInput aria-label='查找' />
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>项目</SidebarGroupLabel>
            <SidebarGroupAction onClick={action}>新建</SidebarGroupAction>
            <SidebarGroupContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton isActive asChild>
                    <a href='#project'>开发</a>
                  </SidebarMenuButton>
                  <SidebarMenuBadge>2</SidebarMenuBadge>
                  <SidebarMenuAction showOnHover>更多</SidebarMenuAction>
                  <SidebarMenuSub>
                    <SidebarMenuSubItem>
                      <SidebarMenuSubButton href='#update' isActive>
                        更新记录
                      </SidebarMenuSubButton>
                    </SidebarMenuSubItem>
                  </SidebarMenuSub>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuSkeleton showIcon />
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
        <SidebarSeparator />
        <SidebarFooter>账户</SidebarFooter>
        <SidebarRail />
      </Sidebar>
      <SidebarInset>内容</SidebarInset>
    </SidebarProvider>,
  )

  const sidebar = container.querySelector('[data-slot=sidebar]')

  expect(sidebar).toHaveAttribute('data-state', 'expanded')

  expect(screen.getByRole('link', { name: '开发' })).toHaveAttribute(
    'data-active',
    'true',
  )

  expect(screen.getByRole('link', { name: '更新记录' })).toHaveAttribute(
    'href',
    '#update',
  )

  fireEvent.click(screen.getByRole('button', { name: '新建' }))
  expect(action).toHaveBeenCalledOnce()

  const [trigger, rail] = screen.getAllByRole('button', { name: '切换侧栏' })

  fireEvent.click(trigger)
  expect(sidebar).toHaveAttribute('data-collapsible', 'icon')
  expect(document.cookie).toContain('sidebar_state=false')
  fireEvent.click(rail)
  expect(sidebar).toHaveAttribute('data-state', 'expanded')
  expect(document.cookie).toContain('sidebar_state=true')
})

it('受控模式通过回调请求切换，固定侧栏始终挂载', () => {
  const change = vi.fn()

  render(
    <SidebarProvider open={false} onOpenChange={change}>
      <Sidebar collapsible='none'>固定导航</Sidebar>
      <SidebarTrigger />
    </SidebarProvider>,
  )

  fireEvent.click(screen.getByRole('button', { name: '切换侧栏' }))
  expect(change).toHaveBeenCalledWith(true)
  expect(screen.getByText('固定导航')).toBeInTheDocument()
})

it('手机侧栏在聚焦和指针进入时共享预加载，只在打开后展示菜单', async () => {
  mobile.mockReturnValue(true)

  const focus = vi.fn()

  render(
    <SidebarProvider>
      <Sidebar side='right'>导航菜单</Sidebar>
      <SidebarTrigger onFocus={focus} />
    </SidebarProvider>,
  )

  const button = screen.getByRole('button', { name: '切换侧栏' })

  expect(load).not.toHaveBeenCalled()
  fireEvent.focus(button)
  fireEvent.pointerOver(button)
  fireEvent.pointerDown(button)
  expect(focus).toHaveBeenCalledOnce()
  expect(screen.queryByText('导航菜单')).toBeNull()
  fireEvent.click(button)

  expect(
    await screen.findByRole('complementary', { name: 'right' }),
  ).toHaveTextContent('导航菜单')

  expect(load).toHaveBeenCalledOnce()
  expect(document.cookie).not.toContain('sidebar_state')
})
