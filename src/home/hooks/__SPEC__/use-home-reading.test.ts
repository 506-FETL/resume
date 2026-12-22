// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { useHomeReading } from '../use-home-reading'

const scroll = vi.fn()
const track = document.createElement('section')
const frame = document.createElement('section')
let height = 1500

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  vi.stubGlobal('innerHeight', 500)
  vi.stubGlobal('scrollY', 0)

  vi.stubGlobal(
    'scrollTo',
    scroll.mockImplementation(({ top }) => vi.stubGlobal('scrollY', top)),
  )

  history.replaceState({ key: 'home' }, '', '/')
  track.id = 'guide'
  frame.className = 'story-frame'
  document.body.append(track)
  track.append(frame)
  height = 1500

  Object.defineProperty(track, 'offsetHeight', {
    configurable: true,
    get: () => height,
  })

  Object.defineProperty(frame, 'offsetHeight', {
    configurable: true,
    get: () => window.innerHeight,
  })

  vi.spyOn(track, 'getBoundingClientRect').mockImplementation(
    () => new DOMRect(0, 400 - window.scrollY, 900, height),
  )
})

afterEach(() => {
  document.body.replaceChildren()
  history.replaceState(null, '', '/')
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function move(y: number) {
  vi.stubGlobal('scrollY', y)
  document.dispatchEvent(new Event('scroll'))
}

test('记录角色和阅读进度，返回时按新布局比例复原，保留路由历史字段', () => {
  const { result, unmount } = renderHook(useHomeReading)

  act(() => result.current.selectRole('frontend'))
  move(900)
  window.dispatchEvent(new Event('pagehide'))

  expect(history.state).toEqual({
    key: 'home',
    homeReading: {
      role: 'frontend',
      place: { spread: 'guide', progress: 0.5 },
    },
  })

  unmount()
  height = 2500

  const restored = renderHook(useHomeReading)

  expect(restored.result.current.role).toBe('frontend')
  expect(scroll).toHaveBeenLastCalledWith({ top: 1400, behavior: 'instant' })
  vi.advanceTimersByTime(30)
  expect(scroll).toHaveBeenCalledTimes(2)
})

test('转屏前被浏览器压缩的滚动位置不覆盖原进度，卸载取消延迟保存', () => {
  const { unmount } = renderHook(useHomeReading)

  move(650)
  document.dispatchEvent(new Event('scrollend'))
  vi.stubGlobal('innerHeight', 300)
  move(450)
  window.dispatchEvent(new Event('resize'))
  expect(scroll).toHaveBeenCalledWith({ top: 700, behavior: 'instant' })
  document.dispatchEvent(new Event('scrollend'))
  unmount()
  vi.runAllTimers()
  expect(history.state).toEqual({ key: 'home' })
})

test('从锚点直接进入时优先定位章节，连续滚动结束后只保存最后一次', () => {
  history.replaceState({}, '', '/#guide')
  track.scrollIntoView = vi.fn()
  renderHook(useHomeReading)
  expect(track.scrollIntoView).toHaveBeenCalledWith({ behavior: 'instant' })
  move(100)
  document.dispatchEvent(new Event('scrollend'))
  move(200)
  document.dispatchEvent(new Event('scrollend'))
  vi.runAllTimers()

  expect(history.state.homeReading.place).toEqual({
    spread: 'cover',
    progress: 0.5,
  })
})
