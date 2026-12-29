// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { AnimatedThemeToggler } from '../animated-theme-toggler'

const { setTheme } = vi.hoisted(() => ({
  setTheme: vi.fn(),
}))

vi.mock('@/components/theme-provider', () => ({
  useTheme: () => ({ resolvedTheme: 'dark', setTheme }),
}))

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: vi.fn(() => false),
}))

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  vi.mocked(useReducedMotion).mockReturnValue(false)
})

it('新主题切换会打断旧过渡，卸载时停止扩散动画，减少动效直接切换', async () => {
  const cancel = vi.fn()
  const animate = vi.fn(() => ({ cancel }))
  const skipTransition = vi.fn()

  const start = vi.fn((update: () => void) => {
    update()

    return { ready: Promise.resolve(), skipTransition }
  })

  const saved = Object.getOwnPropertyDescriptor(document, 'startViewTransition')

  const original = Object.getOwnPropertyDescriptor(
    document.documentElement,
    'animate',
  )

  try {
    Object.assign(document, { startViewTransition: start })
    Object.assign(document.documentElement, { animate })

    const { rerender } = render(<AnimatedThemeToggler duration={330} />)
    const button = screen.getByRole('button')

    vi.spyOn(button, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(20, 30, 20, 30),
    )

    await act(async () => {
      fireEvent.click(button)
      fireEvent.click(button)
    })

    expect(skipTransition).toHaveBeenCalledOnce()

    expect(animate).toHaveBeenCalledExactlyOnceWith(
      {
        clipPath: [
          'circle(0px at 30px 45px)',
          expect.stringContaining('at 30px 45px'),
        ],
      },
      expect.objectContaining({
        duration: 330,
        pseudoElement: '::view-transition-new(root)',
      }),
    )

    vi.mocked(useReducedMotion).mockReturnValue(true)
    rerender(<AnimatedThemeToggler />)
    expect(cancel).toHaveBeenCalledOnce()
    fireEvent.click(button)
    expect(start).toHaveBeenCalledTimes(2)
    expect(setTheme).toHaveBeenLastCalledWith('light')
  } finally {
    if (saved) Object.defineProperty(document, 'startViewTransition', saved)
    else Reflect.deleteProperty(document, 'startViewTransition')
    if (original)
      Object.defineProperty(document.documentElement, 'animate', original)
    else Reflect.deleteProperty(document.documentElement, 'animate')
  }
})
