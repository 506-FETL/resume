// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { toast } from 'sonner'
import type { SupabaseUser } from '@/modules/identity/store'
import useResumeConfigStore from '@/modules/resume/store/config'
import useResumeStore, { type ResumeState } from '@/modules/resume/store/form'
import { useResumeDeletion, useResumeLoaderCleanup } from '../lifecycle'

const io = vi.hoisted(() => ({
  stopSharing: vi.fn(),
  navigate: vi.fn(),
  subscribe: vi.fn(),
}))

vi.mock('@/modules/collaboration/store/session', () => ({
  useCollaborationStore: { getState: () => io },
}))

vi.mock('@/modules/resume/adapters/supabase/library-events', () => ({
  subscribeToResumeConfigUpdates: io.subscribe,
}))

vi.mock('react-router-dom', () => ({ useNavigate: () => io.navigate }))
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }))

const user = { id: 'owner' } as SupabaseUser

beforeEach(() => {
  vi.resetAllMocks()
  io.stopSharing.mockResolvedValue(undefined)
})

afterEach(() => {
  useResumeStore.setState(useResumeStore.getInitialState(), true)
  vi.useRealTimers()
})

test('隐藏页面只提交未同步修改，卸载前先发起退会再释放文档和事件监听', () => {
  const manualSync = vi.fn()
  const cleanup = vi.fn()

  const discard = vi.spyOn(
    useResumeConfigStore.getState(),
    'discardSpacingPreview',
  )

  useResumeStore.setState({ manualSync, cleanup })

  const { unmount } = renderHook(useResumeLoaderCleanup)

  const leave = () =>
    window.dispatchEvent(new Event('beforeunload', { cancelable: true }))

  const hide = () => document.dispatchEvent(new Event('visibilitychange'))

  expect(leave()).toBe(true)
  useResumeStore.setState({ pendingChanges: true })

  const visibility = vi
    .spyOn(document, 'visibilityState', 'get')
    .mockReturnValue('visible')

  hide()
  expect(manualSync).not.toHaveBeenCalled()
  visibility.mockReturnValue('hidden')
  hide()
  expect(manualSync).toHaveBeenCalledOnce()
  expect(leave()).toBe(false)
  expect(manualSync).toHaveBeenCalledTimes(2)

  unmount()
  expect(discard).toHaveBeenCalledOnce()

  expect(io.stopSharing).toHaveBeenCalledWith({
    silent: true,
    bestEffort: true,
  })

  expect(io.stopSharing).toHaveBeenCalledBefore(cleanup)
  expect(cleanup).toHaveBeenCalledOnce()
  hide()
  expect(leave()).toBe(true)
  expect(manualSync).toHaveBeenCalledTimes(2)
  visibility.mockRestore()
})

test.each(['visibilitychange', 'beforeunload'])(
  '自动保存期间继续输入，%s 不等防抖结束就把第二稿排入保存队列，重复触发不多写',
  async (event) => {
    vi.useFakeTimers()
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')

    let finish!: () => void

    const save = vi
      .fn<NonNullable<ResumeState['saveOffline']>>()
      .mockResolvedValue(undefined)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve
          }),
      )

    useResumeStore.setState({
      currentResumeId: 'local-draft',
      isInitialized: true,
      mode: 'offline',
      templateBinding: {
        source: 'official',
        templateId: 'classic',
        templateVersion: 1,
      },
      saveOffline: save,
    })

    const { unmount } = renderHook(useResumeLoaderCleanup)
    const state = useResumeStore.getState
    const target = event === 'beforeunload' ? window : document

    state().updateForm('basics', { name: '第一稿' })
    await vi.advanceTimersByTimeAsync(3000)
    expect(state().isSyncing).toBe(true)
    state().updateForm('basics', { name: '第二稿' })
    target.dispatchEvent(new Event(event, { cancelable: true }))
    target.dispatchEvent(new Event(event, { cancelable: true }))
    expect(save).toHaveBeenCalledOnce()
    finish()
    await vi.advanceTimersByTimeAsync(0)

    expect(save.mock.calls.map(([doc]) => doc.basics.name)).toEqual([
      '第一稿',
      '第二稿',
    ])

    expect(state().pendingChanges).toBe(false)
    await vi.advanceTimersByTimeAsync(3000)
    expect(save).toHaveBeenCalledTimes(2)
    unmount()
  },
)

test('只有当前云端简历被删除时才退出编辑器，离线文档和匿名访问均不订阅', async () => {
  const unsubscribe = vi.fn()

  io.subscribe.mockResolvedValue(unsubscribe)

  const { rerender, unmount } = renderHook(
    ({ id, owner }: { id: string; owner: SupabaseUser }) =>
      useResumeDeletion(id, owner),
    { initialProps: { id: 'local-draft', owner: user } },
  )

  rerender({ id: 'cloud', owner: null })
  expect(io.subscribe).not.toHaveBeenCalled()

  await act(async () => rerender({ id: 'cloud', owner: user }))
  expect(io.subscribe).toHaveBeenCalledOnce()

  const notify = io.subscribe.mock.calls[0][0]

  notify({ eventType: 'UPDATE', old: { resume_id: 'cloud' } })
  notify({ eventType: 'DELETE', old: { resume_id: 'other' } })
  expect(io.navigate).not.toHaveBeenCalled()
  expect(toast.error).not.toHaveBeenCalled()

  notify({
    eventType: 'DELETE',
    old: { resume_id: 'cloud', display_name: '作品集' },
  })

  expect(toast.error).toHaveBeenCalledWith('简历 "作品集" 已在其他窗口被删除', {
    duration: 5000,
  })

  expect(io.navigate).toHaveBeenCalledWith('/resume')
  unmount()
  expect(unsubscribe).toHaveBeenCalledOnce()
})

test('切换文档后才建立的旧订阅立即释放，迟到的删除事件不影响新文档', async () => {
  const unsubscribe = vi.fn()
  const active = vi.fn()
  let finish!: () => void

  io.subscribe
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve(unsubscribe)
        }),
    )
    .mockResolvedValue(active)

  const { rerender, unmount } = renderHook(
    (id: string) => useResumeDeletion(id, user),
    { initialProps: 'a' },
  )

  rerender('b')
  await act(async () => finish())
  expect(unsubscribe).toHaveBeenCalledOnce()
  expect(active).not.toHaveBeenCalled()

  io.subscribe.mock.calls[0][0]({
    eventType: 'DELETE',
    old: { resume_id: 'a' },
  })

  expect(io.navigate).not.toHaveBeenCalled()
  unmount()
  expect(active).toHaveBeenCalledOnce()
})

test('已离开的编辑器不再报告订阅失败，只提示当前文档的错误', async () => {
  io.subscribe
    .mockRejectedValueOnce(new Error('旧错误'))
    .mockRejectedValueOnce(new Error('新错误'))

  const { rerender } = renderHook((id: string) => useResumeDeletion(id, user), {
    initialProps: 'a',
  })

  rerender('b')
  await act(async () => {})
  expect(toast.error).toHaveBeenCalledOnce()
  expect(toast.error).toHaveBeenCalledWith('监听简历更新失败, 新错误')
})
