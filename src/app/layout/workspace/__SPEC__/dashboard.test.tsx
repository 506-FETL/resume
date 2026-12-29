// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DashboardShell } from '@/app/layout/workspace/dashboard-shell'

const api = vi.hoisted(() => ({
  mobile: vi.fn(),
  stars: vi.fn(),
  schedule: vi.fn(),
  ready: vi.fn(),
}))

vi.mock('@/hooks/viewport/use-mobile', () => ({ useIsMobile: api.mobile }))

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: () => true,
}))

vi.mock('@/modules/identity/store', async () => ({
  default: (await import('zustand')).create(() => ({
    currentUser: { id: 'owner' },
    authStatus: 'ready',
  })),
}))

vi.mock('@/routes/workspace/home', () => ({
  isWorkspaceHome: (path: string) => path === '/workspace',
  afterWorkspaceList: api.ready,
}))

vi.mock('@/routes/workspace/mobile-navigation', () => ({
  scheduleMobileNavigation: api.schedule,
}))

vi.mock('@/components/ui/sidebar/mobile-sidebar/load', () => ({
  mobileNavigation: {
    load: () => import('@/components/ui/sidebar/mobile-sidebar'),
  },
}))

vi.mock('@/routes/resume/editor/toolbar', () => ({
  ResumeConfigToolbar: () => <span>编辑选项</span>,
}))

vi.mock('@/app/integrations/github-stars', () => ({
  getGithubStars: api.stars,
}))

vi.mock('@/components/ui/animated-theme-toggler', () => ({
  AnimatedThemeToggler: () => null,
}))

vi.mock('../navigation/assistant-entry', () => ({ AssistantEntry: () => null }))

vi.mock('../account/nav-user', () => ({
  NavUser: () => <button>帐号入口</button>,
}))

vi.mock('@/app/navigation/hooks/use-breadcrumbs', () => ({
  useBreadcrumbs: () => [
    { href: '/workspace', label: '主页' },
    { href: '/resume', label: '简历' },
  ],
}))

function Layout() {
  const { pathname } = useLocation()

  return (
    <DashboardShell routeKey={pathname}>
      <p>{pathname}</p>
    </DashboardShell>
  )
}

function show(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Layout />
    </MemoryRouter>,
  )
}

const animations = Object.getOwnPropertyDescriptor(
  Element.prototype,
  'getAnimations',
)

beforeEach(() => {
  Object.defineProperty(Element.prototype, 'getAnimations', {
    configurable: true,
    value: () => [],
  })

  api.mobile.mockReturnValue(false)
  api.stars.mockResolvedValue({ stars: 42 })
})

afterEach(() => {
  if (animations)
    Object.defineProperty(Element.prototype, 'getAnimations', animations)
  else Reflect.deleteProperty(Element.prototype, 'getAnimations')

  vi.resetAllMocks()
  localStorage.removeItem('sidebarOpen')
  document.cookie = 'sidebar_state=;path=/;max-age=0'
})

it('恢复收起偏好，点击展开后落盘；离开编辑页才读取星标，重新导航复用计数', async () => {
  localStorage.setItem('sidebarOpen', 'false')
  show('/resume/editor')
  expect(screen.getByText('编辑选项')).toBeInTheDocument()

  expect(screen.getByRole('link', { name: '我的简历' })).toHaveAttribute(
    'aria-current',
    'page',
  )

  expect(document.querySelector('[data-slot=sidebar]')).toHaveAttribute(
    'data-state',
    'collapsed',
  )

  fireEvent.click(screen.getByRole('button', { name: '切换导航栏' }))
  expect(localStorage.getItem('sidebarOpen')).toBe('true')
  expect(api.stars).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('link', { name: '职业档案' }))

  const repository = await screen.findByRole('link', { name: /42 颗星/ })

  expect(repository).toHaveAttribute('rel', 'noreferrer')
  fireEvent.click(screen.getByRole('link', { name: '我的简历' }))
  await screen.findByText('/resume')
  expect(api.stars).toHaveBeenCalledOnce()
})

it('工作台等待列表读取通知，星标接口失败时仍可切换导航', async () => {
  api.stars.mockRejectedValueOnce(new Error('离线'))
  show('/workspace')
  expect(api.ready).toHaveBeenCalledOnce()
  expect(api.stars).not.toHaveBeenCalled()
  act(() => api.ready.mock.calls[0][0]())
  await waitFor(() => expect(api.stars).toHaveBeenCalledOnce())
  expect(screen.queryByRole('link', { name: /GitHub/ })).toBeNull()
  expect(screen.getByRole('button', { name: '切换导航栏' })).toBeEnabled()
})

it('窄屏登录后安排导航预加载，选择目标后自动关闭抽屉', async () => {
  api.mobile.mockReturnValue(true)
  show('/resume')
  expect(api.schedule).toHaveBeenCalledOnce()

  expect(
    await screen.findByRole('link', { name: /42 颗星/ }),
  ).toHaveTextContent('42')

  const button = screen.getByRole('button', { name: '切换导航栏' })

  fireEvent.focus(button)
  fireEvent.click(button)

  expect(
    await screen.findByRole('dialog', { name: '主导航' }),
  ).toBeInTheDocument()

  fireEvent.click(screen.getByRole('link', { name: '职业档案' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(await screen.findByText('/experience')).toBeInTheDocument()
})
