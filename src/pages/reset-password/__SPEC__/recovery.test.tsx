// @vitest-environment jsdom
import { beforeEach, afterEach, expect, test, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import {
  updateRecoveryPassword,
  verifyRecoveryIdentity,
} from '@/modules/identity/adapters/recovery'
import { INVALID_RECOVERY_MESSAGE } from '../const'
import { validateRecoveryPassword, isSameRecovery } from '../utils'
import { deferred } from '../../../../tests/support/vitest/deferred'

const api = vi.hoisted(() => ({
  initialize: vi.fn(),
  onAuthStateChange: vi.fn(),
  verifyOtp: vi.fn(),
  getSession: vi.fn(),
  getClaims: vi.fn(),
}))

const privateClient = vi.hoisted(() => ({
  create: vi.fn(),
  setSession: vi.fn(),
  updateUser: vi.fn(),
  stopAutoRefresh: vi.fn(),
}))

vi.mock('@/lib/transport/supabase/client', () => ({ default: { auth: api } }))
vi.mock('@supabase/supabase-js', () => ({ createClient: privateClient.create }))

const session = {
  access_token: 'reset-session',
  refresh_token: 'local',
  user: { id: 'alice' },
}

const claims = {
  sub: 'alice',
  session_id: 'first',
  amr: [{ method: 'recovery' }],
}

const ready = { data: { session }, error: null }

beforeEach(() => {
  vi.resetModules()
  vi.resetAllMocks()
  api.initialize.mockResolvedValue({ error: null })
  api.getSession.mockResolvedValue(ready)
  api.getClaims.mockResolvedValue({ data: { claims } })
  api.verifyOtp.mockResolvedValue(ready)
  privateClient.create.mockReturnValue({ auth: privateClient })
  privateClient.setSession.mockResolvedValue({ data: { user: session.user } })
  privateClient.updateUser.mockResolvedValue({ error: null })
})

afterEach(() => {
  window.history.replaceState({}, '', '/')
  vi.useRealTimers()
})

async function open(url = '/reset-password') {
  window.history.replaceState({}, '', url)

  const { useRecoveryStore } = await import('../store')
  const read = useRecoveryStore.getState

  await Promise.all([read().initialize(), read().initialize()])

  return read
}

test.each([
  ['', '', '请输入新密码'],
  ['12345', '12345', '至少需要 6 个字符'],
  ['123456', '123455', '不一致'],
])('输入无效时不修改密码 %s', async (password, confirm, message) => {
  expect(validateRecoveryPassword(password, confirm)).toContain(message)

  const read = await open()

  expect(await read().submit(password, confirm)).toBe(false)
  expect(read().error).toContain(message)
  expect(privateClient.updateUser).not.toHaveBeenCalled()
})

test('从邮件验证进入重置页，重复挂载只消费一次链接，提交后仍能回到原页面', async () => {
  const read = await open('/reset-password#type=recovery&token_hash=test-code')

  expect(api.initialize).toHaveBeenCalledOnce()

  expect(api.verifyOtp).toHaveBeenCalledExactlyOnceWith({
    type: 'recovery',
    token_hash: 'test-code',
  })

  expect(read().status).toBe('ready')
  read().finishNavigation()
  expect(read().shouldRedirect).toBe(false)

  const Page = (await import('../index')).default
  const user = userEvent.setup()

  render(
    <MemoryRouter initialEntries={['/reset-password?redirect=%2Fprofile']}>
      <Page />
    </MemoryRouter>,
  )

  await user.type(screen.getByLabelText('新密码'), 'sample123')
  await user.type(screen.getByLabelText('确认新密码'), 'sample123')
  await user.click(screen.getByRole('button', { name: '保存新密码' }))

  expect(
    await screen.findByRole('link', { name: '完成，返回原页面' }),
  ).toHaveAttribute('href', '/profile')

  expect(privateClient.updateUser).toHaveBeenCalledExactlyOnceWith({
    password: 'sample123',
  })

  expect(privateClient.create).toHaveBeenCalledWith(
    'https://p0.invalid',
    expect.any(String),
    expect.objectContaining({
      auth: expect.objectContaining({
        persistSession: false,
        autoRefreshToken: false,
      }),
    }),
  )

  expect(privateClient.stopAutoRefresh).toHaveBeenCalledOnce()
  expect(read().identity).toBeNull()
})

test.each([
  '/reset-password?error=expired',
  '/login#error_description=invalid',
  '/reset-password?code=not-consumed',
])('失效或尚未消费的入口不能保存 %s', async (url) => {
  const read = await open(url)

  expect(read().status).toBe('invalid')
  expect(await read().submit('sample123', 'sample123')).toBe(false)
  expect(privateClient.create).not.toHaveBeenCalled()
})

test('邮件验证失败时显示重新申请入口，保留原目标', async () => {
  api.verifyOtp.mockResolvedValueOnce({
    data: { session: null },
    error: new Error(),
  })

  await open('/reset-password#type=recovery&token_hash=expired')

  const Page = (await import('../index')).default

  render(
    <MemoryRouter initialEntries={['/reset-password?redirect=%2Fresume']}>
      <Page />
    </MemoryRouter>,
  )

  expect(screen.getByRole('alert')).toHaveTextContent(INVALID_RECOVERY_MESSAGE)

  expect(screen.getByRole('link')).toHaveAttribute(
    'href',
    '/forgot-password?redirect=%2Fresume',
  )
})

test('普通访问不会初始化恢复，密码恢复事件触发核验，退出立即使表单失效', async () => {
  const read = await open('/login')

  expect(api.initialize).not.toHaveBeenCalled()

  const notify = api.onAuthStateChange.mock.calls[0][0]

  notify('PASSWORD_RECOVERY', session)
  await waitFor(() => expect(read().status).toBe('ready'))
  notify('SIGNED_IN', session)
  expect(read().status).toBe('ready')
  notify('SIGNED_OUT', null)
  expect(read()).toMatchObject({ status: 'invalid', identity: null })
})

test.each([
  [null],
  [{ ...claims, sub: 'other' }],
  [{ ...claims, session_id: null }],
  [{ ...claims, amr: ['recovery'] }],
  [{ ...claims, amr: [{ method: 'password' }] }],
])('未核实当前恢复身份时拒绝继续 %#', async (invalid) => {
  api.getClaims.mockResolvedValueOnce({ data: { claims: invalid } })

  await expect(verifyRecoveryIdentity()).rejects.toThrow(
    INVALID_RECOVERY_MESSAGE,
  )
})

test('非恢复回调不能误弹重置页，恢复页面则明确提示身份失效', async () => {
  api.getSession.mockResolvedValue({ data: { session: null } })
  expect((await open('/login#access_token=test'))().status).toBe('idle')
  vi.resetModules()
  expect((await open())().status).toBe('invalid')
})

test('核验期间切换会话或同账户重新登录，之前的授权不再适用', async () => {
  api.getSession.mockResolvedValueOnce(ready).mockResolvedValueOnce({
    data: { session: { ...session, access_token: 'changed' } },
  })

  await expect(verifyRecoveryIdentity()).rejects.toThrow(
    INVALID_RECOVERY_MESSAGE,
  )

  const first = await verifyRecoveryIdentity()

  expect(isSameRecovery(first, { ...first, sessionId: 'second' })).toBe(false)
  expect(isSameRecovery(first, { ...first, userId: 'bob' })).toBe(false)
})

test('提交中切换账号时不写入原表单，不允许双击重复提交', async () => {
  const read = await open()
  const pending = deferred<typeof ready>()

  api.getSession.mockReturnValueOnce(pending.promise)

  const submit = () => read().submit('newpass', 'newpass')
  const saving = submit()

  expect(read().submitting).toBe(true)
  expect(await submit()).toBe(false)
  api.onAuthStateChange.mock.calls[0][0]('SIGNED_IN', { access_token: 'bob' })
  pending.resolve(ready)
  expect(await saving).toBe(false)

  expect(read()).toMatchObject({
    identity: null,
    status: 'invalid',
    submitting: false,
  })

  expect(privateClient.updateUser).not.toHaveBeenCalled()
})

test('私有会话与请求账户不一致时不更新，仍释放客户端', async () => {
  const user = await verifyRecoveryIdentity()

  privateClient.setSession.mockResolvedValueOnce({
    data: { user: { id: 'bob' } },
  })

  await expect(updateRecoveryPassword(user, 'newpass')).rejects.toThrow(
    INVALID_RECOVERY_MESSAGE,
  )

  expect(privateClient.updateUser).not.toHaveBeenCalled()
  expect(privateClient.stopAutoRefresh).toHaveBeenCalledOnce()
})

test('写入失败后允许重试，重试成功清除提示并释放两次独立会话', async () => {
  const read = await open()

  privateClient.updateUser.mockResolvedValueOnce({
    error: new Error('暂时离线'),
  })

  expect(await read().submit('newpass', 'newpass')).toBe(false)

  expect(read()).toMatchObject({
    status: 'ready',
    error: '暂时离线',
    submitting: false,
  })

  expect(await read().submit('newpass', 'newpass')).toBe(true)

  expect(read()).toMatchObject({
    status: 'success',
    identity: null,
    error: null,
  })

  expect(privateClient.stopAutoRefresh).toHaveBeenCalledTimes(2)
})
