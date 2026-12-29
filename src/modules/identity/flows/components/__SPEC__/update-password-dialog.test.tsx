// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, it, expect, vi } from 'vitest'
import { UpdatePasswordDialog } from '../update-password-dialog'

const { auth, toast } = vi.hoisted(() => ({
  auth: {
    getUser: vi.fn(),
    signInWithPassword: vi.fn(),
    updateUser: vi.fn(),
    signOut: vi.fn(),
    stopAutoRefresh: vi.fn(),
  },
  toast: { success: vi.fn(), error: vi.fn() },
}))

vi.mock('@/lib/transport/supabase/client', () => ({
  default: { auth: { getUser: auth.getUser } },
}))

vi.mock('@/modules/identity/adapters/account', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@/modules/identity/adapters/account')
  >()),
  accountIdentity: {
    getState: () => ({ userId: 'owner', accountRevision: 1 }),
  },
}))

vi.mock('@/modules/identity/adapters/supabase/isolated-auth', () => ({
  isolatedAuth: () => auth,
}))

vi.mock('sonner', () => ({ toast }))

// Radix 卸载时延后恢复焦点，等它在当前文档完成再释放 jsdom。
afterEach(async () => {
  cleanup()
  await new Promise((resolve) => setTimeout(resolve, 0))
})

const open = () =>
  fireEvent.click(screen.getByRole('button', { name: '修改密码' }))

const fill = (old = 'first1', next = 'second2', confirm = next) => {
  for (const [label, value] of [
    ['旧密码', old],
    ['新密码', next],
    ['确认新密码', confirm],
  ])
    fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

const submit = () =>
  fireEvent.submit(screen.getByLabelText('旧密码').closest('form')!)

beforeEach(() => {
  vi.clearAllMocks()

  auth.getUser.mockResolvedValue({
    data: { user: { id: 'owner', email: 'test@example.invalid' } },
  })

  auth.signInWithPassword.mockResolvedValue({
    data: { user: { id: 'owner' } },
    error: null,
  })

  auth.updateUser.mockResolvedValue({
    data: { user: { id: 'owner' } },
    error: null,
  })

  auth.signOut.mockResolvedValue({ error: null })
  render(<UpdatePasswordDialog />)
  open()
})

it.each([
  ['', 'second2', 'second2', '请输入旧密码'],
  ['first1', '', '', '请输入新密码'],
  ['first1', '123', '123', '新密码至少需要 6 个字符'],
  ['first1', 'first1', 'first1', '新密码不能与旧密码相同'],
  ['first1', 'second2', 'first1', '两次输入的新密码不一致'],
])(
  '校验未通过时不会调用认证服务，提示 %s / %s / %s 对应错误',
  (old, next, confirm, message) => {
    fill(old, next, confirm)
    submit()
    expect(toast.error).toHaveBeenCalledWith(message)
    expect(auth.getUser).not.toHaveBeenCalled()
  },
)

it('账户缺失或校验失败均不更新密码，表单允许重试', async () => {
  fill()
  auth.getUser.mockResolvedValueOnce({ data: { user: null } })

  await act(async () => {
    submit()
  })

  expect(toast.error).toHaveBeenCalledWith('无法获取用户信息')
  expect(auth.signInWithPassword).not.toHaveBeenCalled()

  auth.signInWithPassword.mockResolvedValueOnce({
    error: { code: 'invalid_credentials' },
  })

  await act(async () => {
    submit()
  })

  expect(toast.error).toHaveBeenLastCalledWith('旧密码错误')
  expect(auth.updateUser).not.toHaveBeenCalled()
  expect(screen.getByLabelText('旧密码')).toBeEnabled()
})

it('旧密码验证返回其他账号时终止修改并释放验证会话', async () => {
  auth.signInWithPassword.mockResolvedValueOnce({
    data: { user: { id: 'another' } },
    error: null,
  })

  fill()

  await act(async () => {
    submit()
  })

  expect(auth.updateUser).not.toHaveBeenCalled()
  expect(auth.signOut).toHaveBeenCalledExactlyOnceWith({ scope: 'local' })
  expect(auth.stopAutoRefresh).toHaveBeenCalledOnce()
  expect(toast.error).toHaveBeenCalledWith('无法获取用户信息')
  expect(screen.getByLabelText('旧密码')).toBeEnabled()
})

it('提交中禁止关闭及重复保存，验证通过后更新密码并清空表单', async () => {
  fill()
  submit()
  submit()
  expect(screen.getByLabelText('旧密码')).toBeDisabled()
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
  expect(screen.getByRole('dialog')).toBeInTheDocument()
  await act(async () => {})

  expect(auth.signInWithPassword).toHaveBeenCalledExactlyOnceWith({
    email: 'test@example.invalid',
    password: 'first1',
  })

  expect(auth.updateUser).toHaveBeenCalledExactlyOnceWith({
    password: 'second2',
    current_password: 'first1',
  })

  expect(auth.signOut).toHaveBeenCalledExactlyOnceWith({ scope: 'local' })
  expect(auth.stopAutoRefresh).toHaveBeenCalledOnce()

  expect(toast.success).toHaveBeenCalledWith('密码修改成功')
  expect(screen.queryByRole('dialog')).toBeNull()
  open()

  for (const label of ['旧密码', '新密码', '确认新密码'])
    expect(screen.getByLabelText(label)).toHaveValue('')
  fireEvent.click(screen.getByRole('button', { name: '取消' }))
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('更新失败保留弹窗，不向用户展示服务端错误详情', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  auth.updateUser.mockResolvedValueOnce({ error: new Error('服务端详情') })
  fill()

  await act(async () => {
    submit()
  })

  expect(toast.error).toHaveBeenCalledWith(
    '密码修改未确认，请核对登录状态后重试',
  )

  expect(auth.signOut).toHaveBeenCalledExactlyOnceWith({ scope: 'local' })
  expect(screen.getByLabelText('新密码')).toBeEnabled()
})
