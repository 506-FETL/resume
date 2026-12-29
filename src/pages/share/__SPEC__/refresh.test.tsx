// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import Zoom from '../components/detail/zoom'
import { useSharePageBootstrap } from '../hooks/use-share-page-bootstrap'

const { state, user } = vi.hoisted(() => ({
  state: {
    bootstrapPage: vi.fn(),
    invalidateManagement: vi.fn(),
    leaveManagement: vi.fn(),
    pageStats: { nextExpiry: '' },
  },
  user: { currentUser: { id: 'user' } as { id: string } | null },
}))

vi.mock('@/modules/share/store', () => ({
  default: Object.assign((read: (s: object) => unknown) => read(state), {
    getState: () => state,
  }),
}))

vi.mock('@/modules/identity/store', () => ({
  default: (read: (s: object) => unknown) => read(user),
}))

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: () => true,
}))

beforeEach(() => {
  vi.clearAllMocks()
  user.currentUser = { id: 'user' }
  state.pageStats.nextExpiry = ''
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

test('访客预览放大时复制静态纸页，关闭后回焦且不移动原件', async () => {
  const node = document.createElement('div')

  Object.defineProperties(node, {
    offsetWidth: { value: 720 },
    offsetHeight: { value: 1080 },
  })

  node.textContent = '原版正文'
  render(<Zoom documentRef={{ current: node }} title='实习' />)

  const trigger = screen.getByRole('button', { name: '放大访客预览' })

  fireEvent.click(trigger)
  expect(screen.getByText('原版正文')).not.toBe(node)
  expect(node.isConnected).toBe(false)
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
  await waitFor(() => expect(trigger).toHaveFocus())
})

test('超过浏览器定时器上限的到期时间分段等待，刷新一次，离开页面后取消后续计时', () => {
  vi.useFakeTimers()

  const limit = 2147483647

  state.pageStats.nextExpiry = new Date(Date.now() + limit + 2000).toISOString()

  const { rerender, unmount } = renderHook(() =>
    useSharePageBootstrap(state.pageStats.nextExpiry),
  )

  expect(state.bootstrapPage).toHaveBeenCalledOnce()

  act(() => {
    vi.advanceTimersByTime(limit + 1999)
  })

  expect(state.invalidateManagement).not.toHaveBeenCalled()

  act(() => {
    vi.advanceTimersByTime(1)
  })

  expect(state.invalidateManagement).toHaveBeenCalledOnce()
  state.pageStats.nextExpiry = new Date(Date.now() + 3000).toISOString()
  rerender()
  unmount()
  expect(state.leaveManagement).toHaveBeenCalledOnce()
  vi.advanceTimersByTime(3001)
  expect(state.invalidateManagement).toHaveBeenCalledOnce()
})

test('切换账户重新初始化管理数据，退出登录不请求', () => {
  user.currentUser = null

  const { rerender } = renderHook(() =>
    useSharePageBootstrap(state.pageStats.nextExpiry),
  )

  expect(state.bootstrapPage).not.toHaveBeenCalled()
  user.currentUser = { id: 'first' }
  rerender()
  user.currentUser = { id: 'second' }
  rerender()
  expect(state.leaveManagement).toHaveBeenCalledOnce()
  expect(state.bootstrapPage).toHaveBeenCalledTimes(2)
})
