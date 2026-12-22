// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, it, expect, vi } from 'vitest'
import { useFetchData } from '../../loading/use-fetch-data'
import { useDebounce } from '../use-debounce'
import { useThrottledCallback } from '../use-throttled-callback'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('切换目标取消旧请求，迟到的成功与失败均不覆盖新数据，失败可重试', async () => {
  const requests: {
    signal: AbortSignal
    resolve: (value: string) => void
    reject: (reason: string) => void
  }[] = []

  const fetcher = (signal: AbortSignal) =>
    new Promise<string>((resolve, reject) => {
      requests.push({ signal, resolve, reject })
    })

  const { result, rerender, unmount } = renderHook(
    (key: string) => useFetchData(fetcher, [key]),
    { initialProps: 'A' },
  )

  rerender('B')
  expect(requests[0].signal.aborted).toBe(true)
  act(() => result.current.refetch())
  await act(async () => requests[2].resolve('B'))

  await act(async () => {
    requests[1].reject('已取消')
    requests[0].resolve('A')
  })

  expect(result.current).toMatchObject({
    data: 'B',
    loading: false,
    error: null,
  })

  act(() => result.current.setData('草稿'))
  act(() => result.current.refetch())
  expect(result.current).toMatchObject({ data: '草稿', loading: true })
  await act(async () => requests[3].reject('断网'))

  expect(result.current).toMatchObject({
    data: null,
    loading: false,
    error: '断网',
  })

  act(() => result.current.refetch())
  expect(result.current.error).toBeNull()
  unmount()
  expect(requests[4].signal.aborted).toBe(true)
})

it('防抖从最后一次输入计时，节流按首个窗口触发，均使用最新回调且卸载后取消', () => {
  vi.useFakeTimers()

  const old = vi.fn()
  const next = vi.fn()

  const { result, rerender, unmount } = renderHook(
    (fn: (s: string) => void) => ({
      debounce: useDebounce(fn, 100),
      throttle: useThrottledCallback(fn, 100),
    }),
    { initialProps: old },
  )

  const callbacks = result.current

  callbacks.debounce('旧')
  callbacks.throttle('旧')
  vi.advanceTimersByTime(60)
  callbacks.debounce('防抖')
  callbacks.throttle('节流')
  rerender(next)
  vi.advanceTimersByTime(40)
  expect(next.mock.calls).toEqual([['节流']])
  vi.advanceTimersByTime(60)
  expect(next.mock.calls).toEqual([['节流'], ['防抖']])
  expect(old).not.toHaveBeenCalled()
  callbacks.debounce('卸载')
  callbacks.throttle('卸载')
  unmount()
  vi.advanceTimersByTime(200)
  expect(next).toHaveBeenCalledTimes(2)
})

it('短屏媒体查询随屏幕变化重新读取，卸载后解除订阅', async () => {
  const media = Object.assign(new EventTarget(), { matches: false })

  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => media),
  )

  const remove = vi.spyOn(media, 'removeEventListener')

  const { useIsShortViewport } =
    await import('../../viewport/use-is-short-viewport')

  const { result, unmount } = renderHook(useIsShortViewport)

  expect(result.current).toBe(false)
  media.matches = true

  act(() => {
    media.dispatchEvent(new Event('change'))
  })

  expect(result.current).toBe(true)
  unmount()
  expect(remove).toHaveBeenCalledWith('change', expect.any(Function))
})
