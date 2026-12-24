// @vitest-environment jsdom
import { act, render, screen, waitFor } from '@testing-library/react'
import { createRef } from 'react'
import { afterEach, it, expect, vi } from 'vitest'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import {
  GithubStars,
  GithubStarsIcon,
  GithubStarsLogo,
  GithubStarsNumber,
  GithubStarsParticles,
} from '../../../app/integrations/github-stars-button'
import { Slot } from '../primitives/animate/slot'
import { SlidingNumber } from '../primitives/texts/sliding-number'

const read = vi.hoisted(() => vi.fn())

vi.mock('@/app/integrations/github-stars', () => ({ getGithubStars: read }))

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

it('读取到星标后才展示，减少动效直接显示最新值并禁用粒子', async () => {
  read.mockResolvedValueOnce({ stars: 123 })

  const { container } = render(
    <GithubStars asChild>
      <a href='#project'>
        <GithubStarsParticles count={3} data-testid='particle'>
          <GithubStarsIcon icon={GithubStarsLogo} />
        </GithubStarsParticles>
        <GithubStarsNumber />
      </a>
    </GithubStars>,
  )

  expect(screen.queryByRole('link')).toBeNull()
  expect(await screen.findByRole('link')).toHaveTextContent('123')

  await waitFor(() =>
    expect(
      container.querySelector('[data-slot=github-stars-icon]'),
    ).toHaveAttribute('data-complete', 'true'),
  )

  expect(screen.queryByTestId('particle')).toBeNull()
})

it('回退到显式值后忽略旧请求的迟到结果', async () => {
  let resolve!: (value: { stars: number }) => void

  read.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done
      }),
  )

  const view = (value?: number) => (
    <GithubStars value={value}>
      <GithubStarsNumber />
    </GithubStars>
  )

  const { rerender } = render(view())

  await waitFor(() => expect(read).toHaveBeenCalledOnce())
  rerender(view(12))
  await act(async () => resolve({ stars: 123 }))
  expect(screen.getByText('12')).toBeInTheDocument()
  expect(screen.queryByText('123')).toBeNull()
})

it('请求失败保持隐藏，明确的零值正常展示，允许动效时生成指定数量粒子', async () => {
  read.mockRejectedValueOnce(new Error('网络失败'))

  const { rerender, container } = render(
    <GithubStars>
      <GithubStarsNumber />
    </GithubStars>,
  )

  await waitFor(() => expect(read).toHaveBeenCalledOnce())
  expect(container).toBeEmptyDOMElement()

  rerender(
    <GithubStars value={0}>
      <GithubStarsNumber />
    </GithubStars>,
  )

  expect(screen.getByText('0')).toBeInTheDocument()
  vi.mocked(useReducedMotion).mockReturnValue(false)

  rerender(
    <GithubStars value={0}>
      <GithubStarsParticles data-testid='particle' side='right' count={4}>
        <GithubStarsLogo />
      </GithubStarsParticles>
    </GithubStars>,
  )

  expect(screen.getAllByTestId('particle')).toHaveLength(4)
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

it('Slot 将子元素和外层引用绑定到同一节点，合并样式并在卸载清空引用', () => {
  const internal = createRef<HTMLButtonElement>()
  const outer = vi.fn()

  const { unmount } = render(
    <Slot ref={outer} className='outer' style={{ opacity: 0.8 }}>
      <button ref={internal} className='inner' style={{ margin: 2 }}>
        打开
      </button>
    </Slot>,
  )

  expect(outer).toHaveBeenCalledWith(internal.current)
  expect(internal.current).toHaveClass('outer', 'inner')
  expect(internal.current).toHaveStyle({ opacity: '0.8', margin: '2px' })
  unmount()
  expect(outer).toHaveBeenLastCalledWith(null)
  expect(internal.current).toBeNull()
})
