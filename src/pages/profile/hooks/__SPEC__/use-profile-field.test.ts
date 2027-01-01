// @vitest-environment jsdom
import { AuthApiError } from '@supabase/supabase-js'
import { act, renderHook } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import { updateProfile } from '@/modules/identity/adapters/profile-service'
import { toast } from 'sonner'
import { useProfileField } from '../use-profile-field'

vi.mock('@/modules/identity/adapters/profile-service', () => ({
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

  vi.mocked(updateProfile)
    .mockRejectedValueOnce(
      new AuthApiError('private details', 422, 'email_exists'),
    )
    .mockRejectedValueOnce(Error('内部详情'))
    .mockResolvedValueOnce('pending')

  act(() => result.current.changeDraft('used@example.org'))
  await act(() => result.current.save())
  expect(result.current.error).toContain('邮箱已注册')
  expect(result.current.error).not.toContain('private')
  expect(result.current.draft).toBe('used@example.org')
  act(() => result.current.changeDraft(' new@example.org '))
  await act(() => result.current.save())
  expect(result.current.error).toContain('更换未确认')
  expect(result.current.editing).toBe(true)
  await act(() => result.current.save())

  expect(updateProfile).toHaveBeenLastCalledWith('email', 'new@example.org')

  expect(toast.success).toHaveBeenCalledWith(
    expect.stringContaining('验证邮件'),
  )

  expect(result.current.editing).toBe(false)
})

test('编辑时已收到新值，保留草稿并提示重新打开', async () => {
  const { result, rerender } = renderHook(
    (name: string) => useProfileField('name', name),
    { initialProps: '原名' },
  )

  act(() => result.current.changeOpen(true))
  act(() => result.current.changeDraft('草稿'))
  rerender('新名字')
  await act(() => result.current.save())
  expect(updateProfile).not.toHaveBeenCalled()
  expect(result.current.error).toContain('重新打开')
  expect(result.current.draft).toBe('草稿')
  act(() => result.current.changeOpen(false))
  act(() => result.current.changeOpen(true))
  expect(result.current.draft).toBe('新名字')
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

  expect(updateProfile).toHaveBeenCalledExactlyOnceWith('full_name', '昵称')
})
