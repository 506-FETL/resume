// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { beforeEach, afterEach, expect, test, vi } from 'vitest'
import { DEFAULT_RESUME_APPEARANCE } from '@/modules/resume/contracts/schema/config/appearance'
import type { ORDERType } from '@/modules/resume/contracts/fields'
import { createChannel } from '@/modules/collaboration/adapters/__SPEC__/realtime-channel'
import {
  COLLAB_UI_STATE_EVENT,
  COLLAB_UI_ACTION_EVENT,
} from '@/modules/collaboration/adapters/ui-channel/constants'
import {
  createUIActionPayload,
  createUIStatePayload,
} from '@/modules/collaboration/adapters/ui-channel/channel'
import { useConfigBroadcast } from '../use-config-broadcast'
import { useSectionToggleBroadcast } from '../use-section-toggle-broadcast'
import { useTabDrawerBroadcast } from '../use-tab-drawer-broadcast'
import { useScrollSync } from '../use-scroll-sync'
import { useRemoteCollaborationAction } from '../use-remote-collaboration-action'
import { useRealtimeCollaborationUI } from '../use-realtime-collaboration-ui'

const refs = vi.hoisted(() => ({
  reduced: false,
  openSections: [] as string[],
  setSectionOpen: vi.fn(),
  replaceConfig: vi.fn(),
  channel: vi.fn(),
}))

vi.mock('@/lib/transport/supabase/client', () => ({
  default: { channel: refs.channel },
}))

vi.mock(
  import('@/modules/collaboration/adapters/connections'),
  async (original) => ({
    ...(await original()),
    createRealtimeUserId: () => 1,
  }),
)

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: () => refs.reduced,
}))

vi.mock('@/modules/resume/store/form', () => ({
  default: Object.assign(
    (selector: (s: typeof refs) => unknown) => selector(refs),
    { getState: () => refs },
  ),
}))

vi.mock('@/modules/resume/store/config', () => ({
  default: (selector: (s: typeof refs) => unknown) => selector(refs),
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
  vi.useRealTimers()
})

function scroll() {
  const preview = document.createElement('div')

  Object.defineProperties(preview, {
    scrollHeight: { value: 1500, configurable: true },
    clientHeight: { value: 500 },
  })

  const scrollContainerRef = { current: preview }

  const hook = renderHook(
    (followMode: boolean) =>
      useScrollSync({ ...sync, scrollContainerRef, followMode }),
    { initialProps: true },
  )

  return { ...hook, preview }
}

test('本地滚动按实际容器节流，远端操作、临时抑制与卸载均不产生回声', () => {
  const { preview, result, unmount } = scroll()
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

  expect(result.current.getScrollPosition()).toBe(230)
  result.current.suppressScrollSync(100)
  move()
  tick()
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

test('跟随滚动平滑移动、更新目的地并限制在纸张边界，关闭后停止', () => {
  const { preview, result, rerender } = scroll()

  result.current.animateRemoteScrollTo('preview', 600)
  vi.advanceTimersToNextFrame()
  expect(preview.scrollTop).toBeGreaterThan(0)
  expect(preview.scrollTop).toBeLessThan(600)
  result.current.animateRemoteScrollTo('preview', 2000)
  vi.advanceTimersByTime(1600)
  expect(preview.scrollTop).toBe(1000)
  expect(result.current.isAnimatingRemoteScrollRef.current).toBe(false)
  result.current.animateRemoteScrollTo('preview', 0)
  rerender(false)
  vi.advanceTimersByTime(500)
  expect(preview.scrollTop).toBe(1000)
})

test('动画中启用减少动效立即到达目标，窗口滚动保留横向位置', () => {
  const { preview, result, rerender } = scroll()

  result.current.animateRemoteScrollTo('preview', 400)
  refs.reduced = true
  rerender(true)
  expect(preview.scrollTop).toBe(400)

  const spy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})

  result.current.animateRemoteScrollTo('window', -100)

  expect(spy).toHaveBeenCalledWith({
    top: 0,
    left: window.scrollX,
    behavior: 'auto',
  })

  expect(result.current.isAnimatingRemoteScrollRef.current).toBe(false)
})

test('广播本地变更的配置、标签与展开项，忽略远程应用', () => {
  const activeTabId: ORDERType = 'basics'

  const initial = {
    ...DEFAULT_RESUME_APPEARANCE,
    drawerOpen: false,
    activeTabId: activeTabId as ORDERType,
    ...sync,
  }

  const { rerender } = renderHook(
    (props: typeof initial) => {
      useConfigBroadcast(props)
      useSectionToggleBroadcast(props)
      useTabDrawerBroadcast(props)
    },
    { initialProps: initial },
  )

  expect(send).not.toHaveBeenCalled()
  refs.openSections = ['basics']

  rerender({
    ...initial,
    spacing: { ...initial.spacing, pageMargin: 21 },
    theme: { theme: 'blue' },
    font: { ...initial.font, fontSize: 18 },
    drawerOpen: true,
    activeTabId: 'hobbies',
  })

  expect(send.mock.calls.map(([a]) => a.kind)).toEqual([
    'config-spacing',
    'config-font',
    'config-theme',
    'section-toggle',
    'drawer-toggle',
    'tab-switch',
  ])

  refs.openSections = []
  remote.current = true
  rerender(initial)
  expect(send).toHaveBeenCalledTimes(6)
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
    suppressScrollSync: vi.fn(),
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
  apply({ kind: 'config-spacing', data: { pageMargin: 20 } })
  apply({ kind: 'config-theme', data: { theme: 'blue' } })
  apply({ kind: 'config-font', data: { fontSize: 16 } })
  expect(remote.current).toBe(true)
  expect(handlers.setDrawerOpen).toHaveBeenCalledWith(true)
  expect(handlers.updateActiveTabId).toHaveBeenCalledWith('basics')
  expect(refs.setSectionOpen).toHaveBeenCalledWith('hobbies', true)

  expect(refs.replaceConfig.mock.calls).toEqual([
    [{ spacing: { pageMargin: 20 } }],
    [{ theme: { theme: 'blue' } }],
    [{ font: { fontSize: 16 } }],
  ])

  vi.advanceTimersToNextFrame()
  expect(remote.current).toBe(false)
  apply({ kind: 'scroll', target: 'preview', position: 30 })
  expect(handlers.animateRemoteScrollTo).toHaveBeenCalledWith('preview', 30)
  expect(handlers.suppressScrollSync).toHaveBeenCalledOnce()
  unmount()
  expect(remote.current).toBe(false)
})

test('订阅完成后发布最新状态，按连接更新成员，拒收自身回声，断线清空成员', async () => {
  const channel = createChannel()

  refs.channel.mockReturnValue(channel)

  const onRemoteAction = vi.fn()

  const { result, rerender, unmount } = renderHook(
    (enabled: boolean) =>
      useRealtimeCollaborationUI({
        roomName: 'room',
        userName: '我',
        color: '#123',
        actionBroadcastEnabled: enabled,
        activeTabId: 'basics',
        drawerOpen: enabled,
        onRemoteAction,
      }),
    { initialProps: false },
  )

  await act(async () => {
    await channel.status()
  })

  expect(channel.track).toHaveBeenCalledOnce()

  const action = { kind: 'drawer-toggle' as const, open: true }

  result.current.broadcastUIAction(action)

  expect(channel.send).not.toHaveBeenCalledWith(
    expect.objectContaining({ event: COLLAB_UI_ACTION_EVENT }),
  )

  rerender(true)
  vi.advanceTimersByTime(101)

  expect(channel.send).toHaveBeenCalledWith(
    expect.objectContaining({
      event: COLLAB_UI_STATE_EVENT,
      payload: expect.objectContaining({
        state: { drawerOpen: true, activeTabId: 'basics' },
      }),
    }),
  )

  result.current.broadcastUIAction(action)

  expect(channel.send).toHaveBeenLastCalledWith(
    expect.objectContaining({ event: COLLAB_UI_ACTION_EVENT }),
  )

  const join = () =>
    channel.emit(COLLAB_UI_STATE_EVENT, {
      payload: createUIStatePayload({
        identity,
        drawerOpen: false,
        activeTabId: 'basics',
      }),
    })

  act(join)

  expect(result.current.remoteUsers).toMatchObject([
    { userId: 2, drawerOpen: false },
  ])

  act(() => {
    channel.emit(COLLAB_UI_ACTION_EVENT, {
      payload: createUIActionPayload(identity, action),
    })
  })

  expect(onRemoteAction).toHaveBeenCalledOnce()

  act(() => {
    channel.emit('leave', { leftPresences: [{ userId: 2 }] })
  })

  expect(result.current.remoteUsers).toHaveLength(0)
  act(join)

  await act(async () => {
    await channel.status('CLOSED')
  })

  expect(result.current.remoteUsers).toEqual([])
  unmount()
  expect(channel.unsubscribe).toHaveBeenCalledOnce()
})
