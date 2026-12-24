// @vitest-environment jsdom
import { createRef } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, it, expect, vi } from 'vitest'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { AutoScrollContainer } from '../auto-scroll-container'
import type { AutoScrollContainerHandle } from '../auto-scroll-container'

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: vi.fn(() => false),
}))

afterEach(() => {
  vi.useRealTimers()
  vi.mocked(useReducedMotion).mockReturnValue(false)
})

function setup() {
  vi.useFakeTimers()

  const ref = createRef<AutoScrollContainerHandle>()

  const view = (dependency: number, enabled = true) => (
    <AutoScrollContainer
      role='log'
      ref={ref}
      dependency={dependency}
      enabled={enabled}
      renderOverlay={({ atBottom, scrollToBottom }) =>
        !atBottom && <button onClick={scrollToBottom}>回到底部</button>
      }
    >
      {dependency}
    </AutoScrollContainer>
  )

  const { rerender } = render(view(0, false))
  const log = screen.getByRole('log')
  const scroll = vi.fn()

  Object.defineProperties(log, {
    scrollHeight: { value: 1000 },
    clientHeight: { value: 300 },
    scrollTo: { value: scroll },
  })

  const update = (value: number, enabled = true) =>
    rerender(view(value, enabled))

  update(1)
  expect(scroll).toHaveBeenCalledWith({ top: 1000, behavior: 'auto' })
  act(() => vi.advanceTimersToNextFrame())
  scroll.mockClear()

  return { log, scroll, update, ref }
}

it('滚轮上翻暂停贴底，主动返回后跟随下一次追加', () => {
  const { log, update, scroll } = setup()

  fireEvent.scroll(log)
  expect(screen.queryByRole('button')).toBeNull()
  fireEvent.wheel(log, { deltaY: -10 })
  log.scrollTop = 340
  fireEvent.scroll(log)
  update(2)
  expect(scroll).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: '回到底部' }))
  expect(scroll).toHaveBeenCalledWith({ top: 1000, behavior: 'smooth' })
  fireEvent.scroll(log)
  expect(screen.queryByRole('button')).toBeNull()
  update(3)
  expect(scroll).toHaveBeenLastCalledWith({ top: 1000, behavior: 'auto' })
})

it('触摸下拉后暂停，反向滑动到阈值内恢复，关闭再启用时首帧立即跟随', () => {
  const { log, update, scroll, ref } = setup()

  fireEvent.touchStart(log, { touches: [{ clientY: 10 }] })
  fireEvent.touchMove(log, { touches: [{ clientY: 70 }] })
  update(2)
  expect(scroll).not.toHaveBeenCalled()
  log.scrollTop = 675
  fireEvent.touchMove(log, { touches: [{ clientY: 40 }] })
  update(3)
  expect(scroll).toHaveBeenCalledOnce()
  act(() => ref.current?.pauseAutoScroll())
  update(4, false)
  expect(scroll).toHaveBeenCalledOnce()
  update(5)
  expect(scroll).toHaveBeenCalledTimes(2)
})

it('开启减少动效后停止原生平滑滚动，点击回到底部直接定位', () => {
  const { log, update, scroll, ref } = setup()

  log.scrollTop = 230
  act(() => ref.current?.pauseAutoScroll())
  vi.mocked(useReducedMotion).mockReturnValue(true)
  update(2)
  expect(scroll).toHaveBeenCalledWith({ top: 230, behavior: 'auto' })
  fireEvent.click(screen.getByRole('button'))
  expect(scroll).toHaveBeenLastCalledWith({ top: 1000, behavior: 'auto' })
})
