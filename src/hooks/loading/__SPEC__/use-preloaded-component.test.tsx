// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { usePreloadedComponent } from '../use-preloaded-component'
import { expect, test, vi } from 'vitest'
import { preloadComponent } from '@/lib/loading/preload-component'

test('分享阅读不下载管理外壳，离开时的迟到结果只供再次访问使用', async () => {
  const Shell = () => null
  let finish!: () => void

  const gate = new Promise<void>((resolve) => {
    finish = resolve
  })

  const load = vi.fn(async () => {
    await gate

    return { default: Shell }
  })

  const shell = preloadComponent(load)

  const view = renderHook((enabled) => usePreloadedComponent(shell, enabled), {
    initialProps: false,
  })

  expect(load).not.toHaveBeenCalled()
  view.rerender(true)
  expect(load).toHaveBeenCalledTimes(1)
  view.rerender(false)

  await act(async () => {
    finish()
    await shell.load()
  })

  expect(view.result.current).toBeUndefined()

  await act(async () => view.rerender(true))
  expect(view.result.current).toBe(Shell)
  expect(load).toHaveBeenCalledTimes(1)
})
