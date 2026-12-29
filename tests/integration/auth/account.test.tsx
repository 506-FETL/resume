// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { AuthApiError } from '@supabase/supabase-js'
import Login from '@/pages/login'
import Signup from '@/pages/sign-up'
import ForgotPassword from '@/pages/forgot-password'
import Settings from '@/pages/settings'
import NotFound from '@/pages/[...all]'
import { deferred } from '../../support/vitest/deferred'

const auth = vi.hoisted(() => ({
  signIn: vi.fn(),
  signUp: vi.fn(),
  reset: vi.fn(),
  setCurrentUser: vi.fn(),
  authStatus: 'anonymous',
}))

vi.mock(
  import('@/modules/identity/adapters/supabase/auth'),
  async (importOriginal) => ({
    ...(await importOriginal()),
    SignInWithEmailAndPassword: auth.signIn,
    SignUpWithEmail: auth.signUp,
  }),
)

vi.mock('@/lib/transport/supabase/client', () => ({
  default: { auth: { resetPasswordForEmail: auth.reset } },
}))

vi.mock('@/modules/identity/store', () => ({
  default: Object.assign(
    (select: (state: typeof auth) => unknown) => select(auth),
    { getState: () => auth },
  ),
}))

beforeEach(() => {
  vi.resetAllMocks()
  auth.authStatus = 'anonymous'
})

function Destination() {
  const { pathname, search, hash } = useLocation()

  return <h1>{pathname + search + hash}</h1>
}

function visit(path: string) {
  const user = userEvent.setup()

  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path='/login' element={<Login />} />
        <Route path='/sign-up' element={<Signup />} />
        <Route path='/forgot-password' element={<ForgotPassword />} />
        <Route path='/settings' element={<Settings />} />
        {['/workspace', '/profile', '/resume'].map((target) => (
          <Route path={target} key={target} element={<Destination />} />
        ))}
        <Route path='*' element={<NotFound />} />
      </Routes>
    </MemoryRouter>,
  )

  return user
}

const email = 'reader@example.test'
const password = 'sample789'
const target = '/resume?id=example#education'
const query = '?redirect=' + encodeURIComponent(target)
const button = (name: string) => screen.getByRole('button', { name })

test('登录失败保留输入，再次提交期间禁用表单，成功后回到原简历位置', async () => {
  const request = deferred<{ id: string }>()

  auth.signIn
    .mockRejectedValueOnce(
      new AuthApiError('denied', 400, 'invalid_credentials'),
    )
    .mockReturnValueOnce(request.promise)

  const user = visit('/login' + query)

  await user.type(screen.getByLabelText('邮箱'), email)

  const field = screen.getByLabelText('密码')

  await user.type(field, password)
  await user.click(button('显示密码'))
  expect(field).toHaveAttribute('type', 'text')
  await user.click(button('隐藏密码'))
  expect(field).toHaveAttribute('type', 'password')
  await user.click(button('登录'))
  expect(await screen.findByRole('alert')).toHaveTextContent('邮箱或密码不正确')
  expect(field).toHaveValue(password)

  const submit = button('登录')

  await user.click(submit)
  expect(submit).toBeDisabled()
  expect(auth.signIn).toHaveBeenLastCalledWith(email, password)
  expect(auth.setCurrentUser).not.toHaveBeenCalled()
  request.resolve({ id: 'reader' })
  expect(await screen.findByRole('heading', { name: target })).toBeVisible()
  expect(auth.setCurrentUser).toHaveBeenCalledWith({ id: 'reader' })
})

test('从登录进入注册，密码不同不发送，重试成功的邮件和登录链接保留原目标', async () => {
  auth.signUp
    .mockRejectedValueOnce(new TypeError('offline'))
    .mockResolvedValueOnce({})

  const user = visit('/login' + query)

  await user.click(screen.getByRole('link', { name: '注册账号' }))
  await user.type(screen.getByLabelText('邮箱'), email)
  await user.type(screen.getByLabelText('密码'), password)
  await user.type(screen.getByLabelText('确认密码'), password.slice(0, -1))
  await user.click(button('注册'))
  expect(await screen.findByRole('alert')).toHaveTextContent('不匹配')
  expect(auth.signUp).not.toHaveBeenCalled()
  await user.type(screen.getByLabelText('确认密码'), '9')
  await user.click(button('注册'))
  expect(await screen.findByRole('alert')).toHaveTextContent('网络连接失败')
  await user.click(button('注册'))
  expect(await screen.findByRole('status')).toHaveTextContent(email)

  expect(auth.signUp).toHaveBeenLastCalledWith(
    email,
    password,
    location.origin + '/login' + query,
  )

  await user.click(screen.getByRole('link', { name: '返回登录' }))

  expect(screen.getByRole('link', { name: '忘记密码？' })).toHaveAttribute(
    'href',
    '/forgot-password' + query,
  )
})

test.each([
  ['', ''],
  [query, query],
  ['?redirect=https://example.test', '?redirect=%2Fresume'],
])('找回密码保留站内地址并允许改邮箱重发 %s', async (input, output) => {
  auth.reset
    .mockResolvedValueOnce({ error: new Error('private details') })
    .mockResolvedValue({ error: null })

  const user = visit('/forgot-password' + input)

  await user.type(screen.getByLabelText('邮箱'), email)
  await user.click(button('发送重置邮件'))
  expect(await screen.findByRole('alert')).toHaveTextContent('暂时无法发送邮件')
  await user.click(button('发送重置邮件'))
  expect(await screen.findByRole('status')).toHaveTextContent(email)

  expect(auth.reset).toHaveBeenLastCalledWith(email, {
    redirectTo: location.origin + '/reset-password' + output,
  })

  await user.click(button('修改邮箱'))
  await waitFor(() => expect(screen.getByLabelText('邮箱')).toHaveValue(email))

  expect(screen.getByRole('link', { name: '返回登录' })).toHaveAttribute(
    'href',
    '/login' + output,
  )
})

test.each(['/login', '/sign-up'])(
  '已登录访问 %s 直接返回站内目标',
  async (path) => {
    auth.authStatus = 'authenticated'
    visit(path + query)
    expect(await screen.findByRole('heading', { name: target })).toBeVisible()
  },
)

test('原设置入口跳转个人资料', async () => {
  visit('/settings')
  expect(await screen.findByRole('heading', { name: '/profile' })).toBeVisible()
})

test('失效链接显示 404，可以回到工作台', async () => {
  const user = visit('/removed')

  expect(screen.getByRole('heading')).toHaveTextContent('找不到这个页面')
  await user.click(screen.getByRole('link', { name: '返回首页' }))
  expect(screen.getByRole('heading')).toHaveTextContent('/workspace')
})
