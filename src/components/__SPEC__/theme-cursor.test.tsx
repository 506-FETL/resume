// @vitest-environment jsdom
import { act, render, renderHook, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Cursor } from '../cursor'
import { ThemeProvider, useTheme } from '../theme-provider'

const dispose = vi.hoisted(() => vi.fn())

vi.mock('perfect-cursors', () => ({
  PerfectCursor: class {
    addPoint: (point: number[]) => void
    dispose = dispose
    constructor(callback: (point: number[]) => void) {
      this.addPoint = callback
    }
  },
}))

afterEach(() => {
  vi.unstubAllGlobals()
  document.documentElement.classList.remove('light', 'dark')
})

it('光标位置和姓名跟随协作者更新，并在离开时释放插值实例', () => {
  const { rerender, unmount } = render(
    <Cursor point={{ x: 5, y: 4 }} color='red' name='甲' />,
  )

  rerender(<Cursor point={{ x: 8, y: 12 }} color='blue' name='乙' />)

  expect(screen.getByText('乙').parentElement).toHaveStyle({
    transform: 'translate(8px, 12px)',
  })

  expect(screen.queryByText('甲')).toBeNull()
  unmount()
  expect(dispose).toHaveBeenCalledOnce()
})

it('本地存储不可用时仍能随系统变化，手动选择后不再被系统覆盖', () => {
  const media = Object.assign(new EventTarget(), { matches: false })

  vi.stubGlobal('matchMedia', () => media)

  vi.stubGlobal('localStorage', {
    getItem() {
      throw Error('blocked')
    },
    setItem() {
      throw Error('blocked')
    },
  })

  const { result } = renderHook(useTheme, { wrapper: ThemeProvider })

  expect(result.current.resolvedTheme).toBe('light')

  const change = (matches: boolean) =>
    act(() => {
      media.dispatchEvent(Object.assign(new Event('change'), { matches }))
    })

  change(true)
  expect(document.documentElement).toHaveClass('dark')
  act(() => result.current.setTheme('light'))
  change(false)
  change(true)

  expect(result.current).toMatchObject({
    systemTheme: 'dark',
    theme: 'light',
    resolvedTheme: 'light',
  })

  expect(document.documentElement).toHaveClass('light')
})
