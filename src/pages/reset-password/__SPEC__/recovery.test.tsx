// @vitest-environment jsdom
import { beforeEach, afterEach, expect, test, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { INVALID_RECOVERY_MESSAGE } from '../const'
import { validateRecoveryPassword } from '../utils'
import { deferred } from '../../../../tests/support/vitest/deferred'

const api = vi.hoisted(() => ({
  initialize: vi.fn(),
  verifyOtp: vi.fn(),
  getClaims: vi.fn(),
  updateUser: vi.fn(),
}))

vi.mock('@/lib/transport/supabase/client', () => ({ default: { auth: api } }))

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
const updated = { data: { user: session.user }, error: null }

beforeEach(() => {
  vi.resetModules()
  vi.resetAllMocks()
  api.initialize.mockResolvedValue({ error: null })
  api.getClaims.mockResolvedValue({ data: { claims } })
  api.verifyOtp.mockResolvedValue(ready)
  api.updateUser.mockResolvedValue(updated)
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
  expect(api.updateUser).not.toHaveBeenCalled()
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

  expect(api.updateUser).toHaveBeenCalledExactlyOnceWith({
    password: 'sample123',
  })
})

test.each([
  '/reset-password?error=expired',
  '/login#error_description=invalid',
  '/reset-password?code=not-consumed',
])('失效或尚未消费的入口不能保存 %s', async (url) => {
  const read = await open(url)

  expect(read().status).toBe('invalid')
  expect(await read().submit('sample123', 'sample123')).toBe(false)
  expect(api.updateUser).not.toHaveBeenCalled()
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

test('普通访问不启动恢复，普通登录会话不能借重置页改密码', async () => {
  await open('/login')
  expect(api.initialize).not.toHaveBeenCalled()

  api.getClaims.mockResolvedValue({
    data: { claims: { amr: [{ method: 'password' }] } },
  })

  expect((await open('/login#access_token=test'))().status).toBe('idle')
  vi.resetModules()

  const read = await open()

  expect(read().status).toBe('invalid')
  expect(await read().submit('sample123', 'sample123')).toBe(false)
  expect(api.updateUser).not.toHaveBeenCalled()
})

test.each([
  ['/#type=recovery&access_token=verified', 'ready'],
  ['/reset-password#type=magiclink&access_token=verified', 'invalid'],
  ['/reset-password?type=recovery', 'invalid'],
  ['/reset-password#type=recovery&access_token=', 'invalid'],
])('邮件验证会话只有从恢复回调进入才能重置密码 %s', async (url, status) => {
  api.getClaims.mockResolvedValue({
    data: { claims: { amr: [{ method: 'otp' }] } },
  })

  const read = await open(url)

  expect(read().status).toBe(status)
  expect(api.verifyOtp).not.toHaveBeenCalled()
})

test('旧链接的会话交换失败时不能用已有登录状态重置密码', async () => {
  api.initialize.mockResolvedValueOnce({ error: new Error('无效回调') })

  const read = await open('/#type=recovery&access_token=invalid')

  expect(read().status).toBe('invalid')
  expect(api.getClaims).not.toHaveBeenCalled()
  expect(await read().submit('sample123', 'sample123')).toBe(false)
  expect(api.updateUser).not.toHaveBeenCalled()
})

test('SDK 已消费的旧恢复链接只核对一次会话，重复提交只写一次', async () => {
  const read = await open(
    '/reset-password#type=recovery&access_token=recovered',
  )

  const pending = deferred<typeof updated>()

  api.updateUser.mockReturnValueOnce(pending.promise)

  const submit = () => read().submit('sample123', 'sample123')
  const saving = submit()

  expect(await submit()).toBe(false)
  pending.resolve(updated)
  expect(await saving).toBe(true)
  expect(api.updateUser).toHaveBeenCalledOnce()
  expect(api.getClaims).toHaveBeenCalledOnce()
})

test('重置密码未收到有效账号时保留表单', async () => {
  const read = await open()

  api.updateUser.mockResolvedValueOnce({ data: { user: {} }, error: null })
  expect(await read().submit('newpass', 'newpass')).toBe(false)
  expect(read().status).toBe('ready')
})

test('写入失败后允许重试，重试成功清除提示', async () => {
  const read = await open()

  api.updateUser.mockResolvedValueOnce({
    error: new Error('暂时离线'),
  })

  expect(await read().submit('newpass', 'newpass')).toBe(false)

  expect(read()).toMatchObject({
    status: 'ready',
    error: '密码重置失败，请稍后重试。',
    submitting: false,
  })

  expect(await read().submit('newpass', 'newpass')).toBe(true)

  expect(read()).toMatchObject({
    status: 'success',
    error: null,
  })
})
