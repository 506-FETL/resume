// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, it, expect, vi } from 'vitest'
import { useDebouncedValue } from '../use-debounce'
import { useThrottledCallback } from '../use-throttled-callback'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('防抖值从最后一次输入开始计时，卸载后取消', () => {
  vi.useFakeTimers()

  const { result, rerender, unmount } = renderHook(
    (s: string) => useDebouncedValue(s, 100),
    { initialProps: '初始' },
  )

  rerender('旧')
  act(() => vi.advanceTimersByTime(60))
  rerender('新')
  act(() => vi.advanceTimersByTime(40))
  expect(result.current).toBe('初始')
  act(() => vi.advanceTimersByTime(60))
  expect(result.current).toBe('新')
  rerender('卸载')
  unmount()
  expect(vi.getTimerCount()).toBe(0)
})

it('节流回调在首个窗口结束后使用最新回调，卸载后取消', () => {
  vi.useFakeTimers()

  const old = vi.fn()
  const next = vi.fn()

  const { result, rerender, unmount } = renderHook(
    (fn: (s: string) => void) => useThrottledCallback(fn, 100),
    { initialProps: old },
  )

  result.current('旧')
  vi.advanceTimersByTime(60)
  result.current('节流')
  rerender(next)
  vi.advanceTimersByTime(40)
  expect(next.mock.calls).toEqual([['节流']])
  expect(old).not.toHaveBeenCalled()
  result.current('卸载')
  unmount()
  vi.advanceTimersByTime(200)
  expect(next).toHaveBeenCalledOnce()
})

it('连续输入按固定窗口更新，手动送出与取消都不会留下计时器', () => {
  vi.useFakeTimers()

  const write = vi.fn()

  const { result } = renderHook(() =>
    useThrottledCallback(write, 100, [], { leading: true }),
  )

  result.current(1)
  vi.advanceTimersByTime(60)
  result.current(2)
  vi.advanceTimersByTime(30)
  result.current(3)
  vi.advanceTimersByTime(10)
  expect(write.mock.calls).toEqual([[1], [3]])
  result.current(4)
  result.current.flush()
  result.current(5)
  result.current.cancel()
  expect(vi.getTimerCount()).toBe(0)
  expect(write.mock.calls).toEqual([[1], [3], [4]])
})
