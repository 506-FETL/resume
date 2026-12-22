// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { Globe } from '../globe'
import { MagicCard } from '../magic-card'
import { AnimatedThemeToggler } from '../animated-theme-toggler'
import { NumberTicker } from '../number-ticker'
import { Highlighter } from '../highlighter'
import { LightRays } from '../light-rays'
import { BackgroundLines } from '../background-lines'
import { LineShadowText } from '../line-shadow-text'

const { create, annotate, setTheme } = vi.hoisted(() => ({
  create: vi.fn(),
  annotate: vi.fn(),
  setTheme: vi.fn(),
}))

vi.mock('cobe', () => ({ default: create }))
vi.mock('rough-notation', () => ({ annotate }))

vi.mock('@/components/theme-provider', () => ({
  useTheme: () => ({ resolvedTheme: 'dark', setTheme }),
}))

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: vi.fn(() => false),
}))

vi.mock('motion/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('motion/react')>()),
  useInView: () => true,
}))

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  vi.mocked(useReducedMotion).mockReturnValue(false)
})

it('地球拖动期间暂停自转，松开后恢复，改变动效偏好重建并释放画布', () => {
  vi.useFakeTimers()

  const destroy = vi.fn()

  create.mockReturnValue({ destroy })

  const { container, rerender, unmount } = render(<Globe />)
  const canvas = container.querySelector('canvas')!

  Object.defineProperty(canvas, 'offsetWidth', { value: 160 })
  fireEvent.resize(window)
  act(() => vi.advanceTimersToNextFrame())
  expect(canvas.style.opacity).toBe('1')

  const state = { phi: 0 }
  const renderFrame = create.mock.calls[0][1].onRender

  renderFrame(state)
  expect(state).toMatchObject({ width: 320, height: 320, phi: 0.005 })
  fireEvent.pointerDown(canvas, { clientX: 5 })
  fireEvent.mouseMove(canvas, { clientX: 25 })
  renderFrame(state)
  expect(state.phi).toBe(0.005)
  expect(canvas.style.cursor).toBe('grabbing')
  fireEvent.pointerUp(canvas)
  expect(canvas.style.cursor).toBe('grab')
  renderFrame(state)
  expect(state.phi).toBeGreaterThan(0.005)
  vi.mocked(useReducedMotion).mockReturnValue(true)
  rerender(<Globe />)
  expect(destroy).toHaveBeenCalledOnce()
  fireEvent.pointerDown(canvas, { clientX: 10 })
  fireEvent.touchMove(canvas, { touches: [{ clientX: 30 }] })
  fireEvent.pointerOut(canvas)

  const next = create.mock.calls[1][1].onRender

  next(state)

  const phi = state.phi

  next(state)
  expect(state.phi).toBe(phi)
  expect(phi).toBeGreaterThan(0)
  unmount()
  expect(destroy).toHaveBeenCalledTimes(2)
})

it('卡片只在鼠标移动或键盘进入时测量，减少动效移除光斑并保留内容', () => {
  const { container, rerender } = render(
    <MagicCard mode='orb'>
      <button>编辑</button>
    </MagicCard>,
  )

  const card = container.querySelector<HTMLElement>('[data-slot=magic-card]')!

  const rect = vi
    .spyOn(card, 'getBoundingClientRect')
    .mockReturnValue(new DOMRect(0, 0, 200, 120))

  expect(card.querySelector('[data-slot=magic-card-orb]')).toHaveStyle({
    mixBlendMode: 'screen',
  })

  fireEvent.pointerMove(card, { pointerType: 'touch' })
  expect(rect).not.toHaveBeenCalled()

  fireEvent.pointerMove(card, {
    pointerType: 'mouse',
    clientX: 30,
    clientY: 50,
  })

  fireEvent.focusIn(screen.getByRole('button'))
  expect(rect).toHaveBeenCalledTimes(2)
  fireEvent.focusOut(card)
  fireEvent.pointerOut(card)
  fireEvent(document, new Event('visibilitychange'))
  vi.mocked(useReducedMotion).mockReturnValue(true)

  rerender(
    <MagicCard mode='orb' borderColor='red'>
      <button>编辑</button>
    </MagicCard>,
  )

  expect(card.querySelector('[data-slot=magic-card-orb]')).toBeNull()
  expect(card.style.borderColor).toBe('red')
  expect(screen.getByRole('button')).toHaveAccessibleName('编辑')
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

it('标记首次测量不重复绘制，尺寸变化后静态重绘并在卸载时断开观察', () => {
  let resize!: () => void
  const disconnect = vi.fn()

  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resize = callback
      }
      observe() {}
      disconnect = disconnect
    },
  )

  const mark = { show: vi.fn(), hide: vi.fn(), remove: vi.fn(), animate: true }

  annotate.mockReturnValue(mark)

  const { unmount } = render(<Highlighter action='underline'>重点</Highlighter>)

  expect(annotate).toHaveBeenCalledWith(
    screen.getByText('重点'),
    expect.objectContaining({ type: 'underline', animate: true }),
  )

  resize()
  expect(mark.show).toHaveBeenCalledOnce()
  resize()
  expect(mark.animate).toBe(false)
  expect(mark.hide).toHaveBeenCalledOnce()
  expect(mark.show).toHaveBeenCalledTimes(2)
  unmount()
  expect(disconnect).toHaveBeenCalledOnce()
  expect(mark.remove).toHaveBeenCalledOnce()
})

it('减少动效时直接显示格式化终值，光线隐藏，文字不丢失', () => {
  const view = (count: number) => (
    <>
      <LightRays count={count} />
      <NumberTicker value={1234.56} decimalPlaces={2} />
      <BackgroundLines>
        <LineShadowText as='h2'>项目经历</LineShadowText>
      </BackgroundLines>
    </>
  )

  const { container, rerender } = render(view(3))

  expect(container.querySelectorAll('[style*="--ray-left"]')).toHaveLength(3)
  vi.mocked(useReducedMotion).mockReturnValue(true)
  rerender(view(3))
  expect(screen.getByText('1,234.56')).toBeInTheDocument()

  expect(screen.getByRole('heading', { name: '项目经历' })).toHaveAttribute(
    'data-text',
    '项目经历',
  )

  expect(container.querySelectorAll('[style*="--ray-left"]')).toHaveLength(0)
})
