// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import { afterEach, it, expect, vi } from 'vitest'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import StarCount from '@/app/layout/workspace/header/star-count'
import { SlidingNumber } from '../primitives/texts/sliding-number'

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: vi.fn(() => true),
}))

vi.mock('motion/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('motion/react')>()),
  useInView: () => true,
}))

afterEach(() => {
  vi.mocked(useReducedMotion).mockReturnValue(true)
  vi.clearAllMocks()
  vi.useRealTimers()
})

it('仓库星标直接使用导航栏的计数，减少动效时不滚动，零值也显示', () => {
  const { container, rerender } = render(<StarCount stars={0} />)

  expect(screen.getByText('0')).toBeInTheDocument()
  expect(container.querySelector('[data-slot=sliding-number]')).toBeNull()

  rerender(<StarCount stars={123} />)
  expect(screen.getByText('123')).toBeInTheDocument()

  expect(
    container.querySelector('[data-slot=github-stars-icon]'),
  ).toHaveAttribute('data-complete', 'true')
})

it('普通动效下先显示滚动数字，星标按进度填充', () => {
  vi.mocked(useReducedMotion).mockReturnValue(false)

  const { container } = render(<StarCount stars={42} />)

  expect(
    container.querySelectorAll('[data-slot=sliding-number-roller]'),
  ).toHaveLength(2)

  expect(
    container.querySelector('[data-slot=github-stars-icon]'),
  ).toHaveAttribute('data-complete', 'false')
})

it('滚动数字保留分组和小数位，同一目标所有位稳定后只通知一次', async () => {
  vi.useFakeTimers()

  const complete = vi.fn()

  const view = (value: number) => (
    <SlidingNumber
      number={value}
      fromNumber={0}
      initiallyStable
      decimalPlaces={2}
      thousandSeparator=','
      decimalSeparator='·'
      onValueAnimationComplete={complete}
    />
  )

  const { container, rerender } = render(view(1234.56))

  expect(screen.getByText(',')).toBeInTheDocument()
  expect(screen.getByText('·')).toBeInTheDocument()

  expect(
    container.querySelectorAll('[data-slot=sliding-number-roller]'),
  ).toHaveLength(6)

  await act(async () => {
    await vi.advanceTimersByTimeAsync(25)
  })

  rerender(view(1234.56))
  expect(complete).toHaveBeenCalledExactlyOnceWith(1234.56)
})
