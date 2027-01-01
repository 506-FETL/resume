// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SidebarProvider } from '@/components/ui/sidebar'
import { AccountMenu } from '../account-menu'

const api = vi.hoisted(() => ({
  user: vi.fn(),
  quota: vi.fn(),
  retry: vi.fn(),
  logout: vi.fn(),
  error: vi.fn(),
}))

vi.mock('@/modules/identity/flows/hooks/use-current-user', () => ({
  default: api.user,
}))

vi.mock('@/modules/model/flows/components/quota/use-ai-quota', () => ({
  useAiQuota: api.quota,
}))

vi.mock('@/modules/identity/adapters/supabase/auth', () => ({
  SignOut: api.logout,
}))

vi.mock('@/app/updates/use-changelog-status', () => ({
  useChangelogStatus: () => ({ hasUnread: true }),
}))

vi.mock('sonner', () => ({ toast: { error: api.error } }))

function Location() {
  const location = useLocation()

  return <output>{location.pathname}</output>
}

beforeEach(() => {
  api.user.mockReturnValue({ id: 'user' })

  api.quota.mockReturnValue({
    quota: { remaining: 3, dailyLimit: 10, plan: 'pro' },
    error: '过期',
    refetch: api.retry,
  })
})

afterEach(() => vi.resetAllMocks())

async function open(path = '/experience') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <SidebarProvider>
        <AccountMenu>
          <button>账户</button>
        </AccountMenu>
        <Location />
      </SidebarProvider>
    </MemoryRouter>,
  )

  fireEvent.keyDown(screen.getByRole('button', { name: '账户' }), {
    key: 'Enter',
  })

  await screen.findByRole('menu')
}

it.each([
  ['/resume/editor?id=r#work', '/resume/editor?id=r#work'],
  ['/reset-password', '/workspace'],
])('访客从 %s 登录时携带正确回跳地址', async (path, returnTo) => {
  api.user.mockReturnValue(null)
  await open(path)

  expect(screen.getByRole('menuitem', { name: '登录' })).toHaveAttribute(
    'href',
    '/login?redirect=' + encodeURIComponent(returnTo),
  )

  expect(
    screen.getByRole('menuitem', { name: /更新日志/ }),
  ).toHaveAccessibleName(/有未读更新/)

  expect(api.quota).not.toHaveBeenCalled()
})

it('额度刷新失败保留已知值和读屏说明，重试不关闭菜单', async () => {
  await open()

  const scale = await screen.findByRole('progressbar', { name: '今日剩余额度' })

  expect(scale).toHaveAttribute('aria-valuetext', '3 / 10 点')
  expect(screen.getByText('PRO')).toBeInTheDocument()

  fireEvent.click(
    screen.getByRole('menuitem', { name: '额度刷新失败，点击重试' }),
  )

  expect(api.retry).toHaveBeenCalledOnce()
  expect(screen.getByRole('menu')).toBeInTheDocument()
})

it('额度首读失败可以重试，登出失败保留当前路径，重试成功后由会话监听统一跳转', async () => {
  api.quota.mockReturnValue({ quota: null, refetch: api.retry })

  api.logout
    .mockRejectedValueOnce(new Error('网络断开'))
    .mockResolvedValueOnce(undefined)

  await open()

  fireEvent.click(
    await screen.findByRole('menuitem', { name: '额度加载失败，点击重试' }),
  )

  expect(api.retry).toHaveBeenCalledOnce()
  fireEvent.click(screen.getByRole('menuitem', { name: '登出' }))

  await waitFor(() =>
    expect(api.error).toHaveBeenCalledWith(expect.stringContaining('网络断开')),
  )

  expect(screen.getByText('/experience')).toBeInTheDocument()

  fireEvent.keyDown(screen.getByRole('button', { name: '账户' }), {
    key: 'Enter',
  })

  fireEvent.click(await screen.findByRole('menuitem', { name: '登出' }))
  await waitFor(() => expect(api.logout).toHaveBeenCalledTimes(2))
  expect(api.error).toHaveBeenCalledOnce()
})

it('无限额度展示角色标签，不播报百分比', async () => {
  api.quota.mockReturnValue({
    quota: { unlimited: true, plan: 'root', dailyLimit: 0, remaining: 0 },
  })

  await open()
  expect(await screen.findByText('无限')).toBeInTheDocument()
  expect(screen.getByText('管理员')).toBeInTheDocument()
  expect(screen.queryByRole('progressbar')).toBeNull()
})
