// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { expect, test, vi } from 'vitest'

test('多个组件共用系统动效监听，最后一个卸载后释放，重新进入仍能响应', async () => {
  const media = Object.assign(new EventTarget(), { matches: false })
  const add = vi.spyOn(media, 'addEventListener')
  const remove = vi.spyOn(media, 'removeEventListener')

  vi.stubGlobal('matchMedia', () => media)

  try {
    const { useReducedMotion } = await import('@/hooks/use-reduced-motion')
    const a = renderHook(useReducedMotion)
    const b = renderHook(useReducedMotion)

    expect(add).toHaveBeenCalledTimes(1)

    act(() => {
      media.matches = true
      media.dispatchEvent(new Event('change'))
    })

    expect(a.result.current).toBe(true)
    expect(b.result.current).toBe(true)
    a.unmount()
    expect(remove).not.toHaveBeenCalled()
    b.unmount()
    expect(remove).toHaveBeenCalledTimes(1)

    const c = renderHook(useReducedMotion)

    expect(c.result.current).toBe(true)
    expect(add).toHaveBeenCalledTimes(2)
    c.unmount()
    expect(remove).toHaveBeenCalledTimes(2)
  } finally {
    vi.unstubAllGlobals()
  }
})
