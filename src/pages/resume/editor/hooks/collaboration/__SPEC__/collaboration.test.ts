// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { beforeEach, afterEach, expect, test, vi } from 'vitest'
import type { ORDERType } from '@/modules/resume/contracts/fields'
import type { CollaborationRoom } from '@/modules/collaboration/contracts/ui'
import {
  COLLAB_UI_STATE_EVENT,
  COLLAB_UI_ACTION_EVENT,
} from '@/modules/collaboration/adapters/ui-channel/constants'
import {
  createUIActionPayload,
  createUIStatePayload,
} from '@/modules/collaboration/adapters/ui-channel/channel'
import { useSectionToggleBroadcast } from '../use-section-toggle-broadcast'
import { useTabDrawerBroadcast } from '../use-tab-drawer-broadcast'
import { useScrollSync } from '../use-scroll-sync'
import { useRemoteCollaborationAction } from '../use-remote-collaboration-action'
import { useRealtimeCollaborationUI } from '../use-realtime-collaboration-ui'

const refs = vi.hoisted(() => ({
  reduced: false,
  openSections: [] as string[],
  setSectionOpen: vi.fn(),
  channel: vi.fn(),
}))

vi.mock('@/lib/transport/supabase/client', () => ({
  default: { channel: refs.channel },
}))

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: () => refs.reduced,
}))

vi.mock('@/modules/resume/store/form', () => ({
  default: Object.assign(
    (selector: (s: typeof refs) => unknown) => selector(refs),
    { getState: () => refs },
  ),
}))

vi.mock('sonner', () => ({ toast: { info: vi.fn() } }))

const identity = { userId: 2, userName: '同伴', color: '#fff' }
const remote = { current: false }
const send = vi.fn()
const sync = { broadcastUIAction: send, isApplyingRemote: remote }

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  refs.openSections = []
  refs.reduced = false
  remote.current = false
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function scroll() {
  const preview = document.createElement('div')

  Object.defineProperties(preview, {
    scrollHeight: { value: 1500, configurable: true },
    clientHeight: { value: 500 },
  })

  preview.scrollTo = vi.fn((options: ScrollToOptions) => {
    if (options.behavior === 'instant') preview.scrollTop = options.top!
  }) as typeof preview.scrollTo

  const scrollContainerRef = { current: preview }

  const hook = renderHook(
    (followMode: boolean) =>
      useScrollSync({ ...sync, scrollContainerRef, followMode }),
    { initialProps: true },
  )

  return { ...hook, preview }
}

test('本地滚动按实际容器节流，远端操作与卸载不产生回声', () => {
  const { preview, unmount } = scroll()
  const tick = () => vi.advanceTimersByTime(85)

  preview.scrollTop = 150
  window.dispatchEvent(new Event('scroll'))
  tick()
  expect(send).not.toHaveBeenCalled()

  const move = () => preview.dispatchEvent(new Event('scroll'))

  move()
  preview.scrollTop = 230
  move()
  tick()

  expect(send).toHaveBeenCalledExactlyOnceWith({
    kind: 'scroll',
    position: 230,
    target: 'preview',
  })

  remote.current = true
  move()
  tick()
  expect(send).toHaveBeenCalledOnce()
  remote.current = false
  preview.scrollTop = 0
  Object.defineProperty(preview, 'scrollHeight', { value: 500 })
  window.dispatchEvent(new Event('scroll'))
  tick()

  expect(send).toHaveBeenLastCalledWith({
    kind: 'scroll',
    position: 0,
    target: 'window',
  })

  move()
  unmount()
  tick()
  expect(send).toHaveBeenCalledTimes(2)
})

test('跟随使用原生平滑滚动，更新目标、限制纸张边界，滚动结束恢复广播', () => {
  const { preview, result } = scroll()

  result.current('preview', 600)

  expect(preview.scrollTo).toHaveBeenCalledWith({
    top: 600,
    behavior: 'smooth',
  })

  result.current('preview', 2000)

  expect(preview.scrollTo).toHaveBeenLastCalledWith({
    top: 1000,
    behavior: 'smooth',
  })

  preview.scrollTop = 1000
  preview.dispatchEvent(new Event('scroll'))
  preview.dispatchEvent(new Event('scrollend'))
  vi.advanceTimersByTime(100)
  expect(send).not.toHaveBeenCalled()
  preview.scrollTop = 900
  preview.dispatchEvent(new Event('scroll'))
  vi.advanceTimersByTime(100)

  expect(send).toHaveBeenCalledExactlyOnceWith({
    kind: 'scroll',
    target: 'preview',
    position: 900,
  })
})

test('用户滚动和关闭跟随立即停止远端滚动', () => {
  const { preview, result, rerender } = scroll()

  result.current('preview', 600)
  preview.scrollTop = 160
  window.dispatchEvent(new Event('wheel'))

  expect(preview.scrollTo).toHaveBeenLastCalledWith({
    top: 160,
    behavior: 'instant',
  })

  preview.scrollTop = 120
  preview.dispatchEvent(new Event('scroll'))
  vi.advanceTimersByTime(100)

  expect(send).toHaveBeenCalledExactlyOnceWith({
    kind: 'scroll',
    target: 'preview',
    position: 120,
  })

  result.current('preview', 400)
  rerender(false)

  expect(preview.scrollTo).toHaveBeenLastCalledWith({
    top: 120,
    behavior: 'instant',
  })
})

test('动画中启用减少动效立即到达目标，窗口滚动不修改横向位置', () => {
  const { preview, result, rerender } = scroll()

  result.current('preview', 400)
  refs.reduced = true
  rerender(true)
  expect(preview.scrollTop).toBe(400)
  preview.dispatchEvent(new Event('scroll'))
  preview.dispatchEvent(new Event('scrollend'))
  preview.scrollTop = 360
  preview.dispatchEvent(new Event('scroll'))
  vi.advanceTimersByTime(85)

  expect(send).toHaveBeenCalledExactlyOnceWith({
    kind: 'scroll',
    target: 'preview',
    position: 360,
  })

  const spy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})

  Object.defineProperty(window, 'scrollY', { value: 80, configurable: true })

  try {
    result.current('window', -100)
    expect(spy).toHaveBeenCalledWith({ top: 0, behavior: 'instant' })
  } finally {
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true })
  }
})

test('远端平滑滚动超过 800ms 时，直到 scrollend 都不反发', () => {
  const { preview, result } = scroll()

  result.current('preview', 1000)
  vi.advanceTimersByTime(900)
  preview.scrollTop = 950
  preview.dispatchEvent(new Event('scroll'))
  vi.advanceTimersByTime(100)
  expect(send).not.toHaveBeenCalled()
})

test('新位置与当前视口重合时停止还在进行的旧动画', () => {
  const { preview, result } = scroll()

  result.current('preview', 1000)
  preview.scrollTop = 250
  result.current('preview', 250.4)

  expect(preview.scrollTo).toHaveBeenLastCalledWith({
    top: 250,
    behavior: 'instant',
  })
})

test('小数像素差跳过多余滚动，不支持 scrollend 时等滚动停下再恢复广播', () => {
  vi.stubGlobal('onscrollend', undefined)

  const { preview, result } = scroll()

  preview.scrollTop = 200
  result.current('preview', 200.4)
  expect(preview.scrollTo).not.toHaveBeenCalled()
  preview.scrollTop = 260
  preview.dispatchEvent(new Event('scroll'))
  vi.advanceTimersByTime(85)

  expect(send).toHaveBeenCalledExactlyOnceWith({
    kind: 'scroll',
    target: 'preview',
    position: 260,
  })

  result.current('preview', 500)

  for (let top = 280; top <= 500; top += 20) {
    preview.scrollTop = top
    preview.dispatchEvent(new Event('scroll'))
    vi.advanceTimersByTime(85)
  }

  vi.advanceTimersByTime(150)
  expect(send).toHaveBeenCalledOnce()
  preview.scrollTop = 420
  preview.dispatchEvent(new Event('scroll'))
  vi.advanceTimersByTime(85)

  expect(send).toHaveBeenLastCalledWith({
    kind: 'scroll',
    target: 'preview',
    position: 420,
  })
})

test('广播本地变更的标签与展开项，忽略远程应用', () => {
  const activeTabId: ORDERType = 'basics'

  const initial = {
    drawerOpen: false,
    activeTabId: activeTabId as ORDERType,
    ...sync,
  }

  const { rerender } = renderHook(
    (props: typeof initial) => {
      useSectionToggleBroadcast(props)
      useTabDrawerBroadcast(props)
    },
    { initialProps: initial },
  )

  expect(send).not.toHaveBeenCalled()
  refs.openSections = ['basics']

  rerender({
    ...initial,
    drawerOpen: true,
    activeTabId: 'hobbies',
  })

  expect(send.mock.calls.map(([a]) => a.kind)).toEqual([
    'section-toggle',
    'drawer-toggle',
    'tab-switch',
  ])

  refs.openSections = []
  remote.current = true
  rerender(initial)
  expect(send).toHaveBeenCalledTimes(3)
  remote.current = false
  refs.openSections = ['hobbies']
  rerender(initial)
  refs.openSections = []
  rerender(initial)

  expect(send).toHaveBeenLastCalledWith({
    kind: 'section-toggle',
    tabId: 'hobbies',
    open: false,
  })
})

test('跟随模式按动作路由到对应状态并在下一帧解除写入保护', () => {
  const handlers = {
    setDrawerOpen: vi.fn(),
    updateActiveTabId: vi.fn(),
    animateRemoteScrollTo: vi.fn(),
  }

  const { result, rerender, unmount } = renderHook(
    (followMode: boolean) =>
      useRemoteCollaborationAction({
        ...handlers,
        followMode,
        isApplyingRemote: remote,
      }),
    { initialProps: false },
  )

  const apply = (action: Parameters<typeof createUIActionPayload>[1]) =>
    result.current(createUIActionPayload(identity, action))

  apply({ kind: 'drawer-toggle', open: true })
  expect(handlers.setDrawerOpen).not.toHaveBeenCalled()
  rerender(true)
  apply({ kind: 'drawer-toggle', open: true })
  apply({ kind: 'tab-switch', tabId: 'basics' })
  apply({ kind: 'section-toggle', tabId: 'hobbies', open: true })
  expect(remote.current).toBe(true)
  expect(handlers.setDrawerOpen).toHaveBeenCalledWith(true)
  expect(handlers.updateActiveTabId).toHaveBeenCalledWith('basics')
  expect(refs.setSectionOpen).toHaveBeenCalledWith('hobbies', true)

  vi.advanceTimersToNextFrame()
  expect(remote.current).toBe(false)
  apply({ kind: 'scroll', target: 'preview', position: 30 })
  expect(handlers.animateRemoteScrollTo).toHaveBeenCalledWith('preview', 30)
  unmount()
  expect(remote.current).toBe(false)
})

test('订阅完成后发布最新状态，按连接更新成员，卸载时移除监听', async () => {
  const send = vi.fn()
  const channel: CollaborationRoom = { id: 1, send }

  const onRemoteAction = vi.fn()

  const { result, rerender, unmount } = renderHook(
    (enabled: boolean) =>
      useRealtimeCollaborationUI({
        room: channel,
        userName: '我',
        color: '#123',
        actionBroadcastEnabled: enabled,
        activeTabId: 'basics',
        drawerOpen: enabled,
        onRemoteAction,
      }),
    { initialProps: false },
  )

  const action = { kind: 'drawer-toggle' as const, open: true }

  result.current.broadcastUIAction(action)

  expect(send).not.toHaveBeenCalledWith(
    expect.objectContaining({ event: COLLAB_UI_ACTION_EVENT }),
  )

  rerender(true)
  vi.advanceTimersByTime(101)

  expect(send).toHaveBeenCalledWith(
    expect.objectContaining({
      event: COLLAB_UI_STATE_EVENT,
      payload: expect.objectContaining({
        state: { drawerOpen: true, activeTabId: 'basics' },
      }),
    }),
  )

  result.current.broadcastUIAction(action)

  expect(send).toHaveBeenLastCalledWith(
    expect.objectContaining({ event: COLLAB_UI_ACTION_EVENT }),
  )

  const join = () =>
    channel.ui?.state(
      createUIStatePayload({
        identity,
        drawerOpen: false,
        activeTabId: 'basics',
      }),
    )

  act(join)

  expect(result.current.remoteUsers).toMatchObject([
    { userId: 2, drawerOpen: false },
  ])

  act(() => {
    channel.ui?.action(createUIActionPayload(identity, action))
  })

  expect(onRemoteAction).toHaveBeenCalledOnce()

  act(() => {
    channel.ui?.leave(2)
  })

  expect(result.current.remoteUsers).toHaveLength(0)
  act(join)

  unmount()
  expect(channel.ui).toBeUndefined()
})
