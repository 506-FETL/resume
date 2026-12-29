// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import { updateProfile } from '@/modules/identity/adapters/profile-service'
import { toast } from 'sonner'
import { useProfileField } from '../use-profile-field'

vi.mock('@/modules/identity/adapters/profile-service', () => ({
  beginProfileEdit: (field: string) => ({
    field,
    owner: 'owner',
    accountRevision: 1,
    expected:
      field === 'email'
        ? 'old@example.org'
        : field === 'full_name'
          ? '原名'
          : null,
  }),
  isCurrentProfileEdit: () => true,
  updateProfile: vi.fn(),
}))

vi.mock('sonner', () => ({ toast: { success: vi.fn() } }))

beforeEach(() => {
  vi.resetAllMocks()
})

test('邮箱格式校验、更新失败、重试、收到验证提示', async () => {
  const { result } = renderHook(() =>
    useProfileField('email', 'old@example.org'),
  )

  act(() => result.current.changeOpen(true))
  act(() => result.current.changeDraft('bad@'))
  await act(() => result.current.save())
  expect(result.current.error).toContain('有效的邮箱')
  expect(updateProfile).not.toHaveBeenCalled()
  vi.mocked(updateProfile).mockRejectedValueOnce(Error())
  act(() => result.current.changeDraft(' new@example.org '))
  await act(() => result.current.save())
  expect(result.current.error).toContain('更换未确认')
  expect(result.current.editing).toBe(true)
  await act(() => result.current.save())

  expect(updateProfile).toHaveBeenLastCalledWith(
    {
      field: 'email',
      owner: 'owner',
      accountRevision: 1,
      expected: 'old@example.org',
    },
    'new@example.org',
  )

  expect(toast.success).toHaveBeenCalledWith(
    expect.stringContaining('验证邮件'),
  )

  expect(result.current.editing).toBe(false)
})

test('用户名不能为空，只有去掉空格后确实变化才写入', async () => {
  const { result } = renderHook(() => useProfileField('name', '原名'))

  act(() => result.current.changeOpen(true))
  act(() => result.current.changeDraft(' '))
  await act(() => result.current.save())
  expect(result.current.error).toBe('用户名不能为空')
  act(() => result.current.changeDraft(' 原名 '))
  await act(() => result.current.save())
  expect(result.current.editing).toBe(false)
  expect(updateProfile).not.toHaveBeenCalled()
  act(() => result.current.changeOpen(true))
  act(() => result.current.changeDraft(' 昵称 '))
  await act(() => result.current.save())

  expect(updateProfile).toHaveBeenCalledExactlyOnceWith(
    {
      field: 'full_name',
      owner: 'owner',
      accountRevision: 1,
      expected: '原名',
    },
    '昵称',
  )
})
