// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, it, expect, vi } from 'vitest'
import { QuotaMeter } from '../quota-meter'
import { QuotaCard } from '../quota-card'
import { UpgradeDialog } from '../upgrade-dialog'
import upgrade from '@/modules/model/store/upgrade-dialog'

const api = vi.hoisted(() => ({ read: vi.fn(), refetch: vi.fn() }))

vi.mock('@/modules/model/flows/components/quota/use-ai-quota', () => ({
  useAiQuota: api.read,
}))

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: () => true,
}))

const quota = { plan: 'max', remaining: 2, dailyLimit: 10, usedToday: 8 }
const button = (name: string) => screen.getByRole('button', { name })

afterEach(() => {
  cleanup()
  upgrade.setState(upgrade.getInitialState())
  vi.resetAllMocks()
})

it('额度卡片保留上次结果与重试，打开说明后可以刷新和关闭', async () => {
  api.read.mockReturnValue({ quota, error: '刷新失败', refetch: api.refetch })

  render(
    <>
      <QuotaCard />
      <UpgradeDialog />
    </>,
  )

  expect(screen.getByText('今日已用 8 点')).toBeInTheDocument()
  fireEvent.click(button('重试'))
  expect(api.refetch).toHaveBeenCalledOnce()
  fireEvent.click(button('额度说明'))

  expect(
    await screen.findByRole('dialog', { name: 'AI 额度说明' }),
  ).toHaveTextContent('今日剩余 2 / 10 点额度')

  fireEvent.click(button('刷新额度'))
  expect(api.refetch).toHaveBeenCalledTimes(2)
  fireEvent.click(button('我知道了'))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(upgrade.getState().open).toBe(false)
})

it('额度计量条区分加载、失败、剩余、耗尽和无限', () => {
  api.read.mockReturnValue({ loading: true })

  const { container, rerender } = render(<QuotaMeter />)

  expect(container).not.toBeEmptyDOMElement()
  api.read.mockReturnValue({ error: '失败', refetch: api.refetch })
  rerender(<QuotaMeter />)
  fireEvent.click(button('额度加载失败，点击重试'))
  expect(api.refetch).toHaveBeenCalledOnce()
  api.read.mockReturnValue({ quota, error: '刷新失败', refetch: api.refetch })
  rerender(<QuotaMeter />)
  fireEvent.click(button('额度刷新失败，点击重试'))
  expect(api.refetch).toHaveBeenCalledTimes(2)
  expect(screen.getByText('今日剩余 2/10')).toBeInTheDocument()
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '80')

  const resetAt = new Date()

  resetAt.setDate(resetAt.getDate() + 1)
  resetAt.setHours(8, 0)

  api.read.mockReturnValue({
    quota: { ...quota, remaining: 0, resetAt: resetAt.toISOString() },
  })

  rerender(<QuotaMeter />)

  expect(
    screen.getByText(/今日额度已用完，明日 08:00 恢复/),
  ).toBeInTheDocument()

  expect(screen.queryByRole('progressbar')).toBeNull()
  api.read.mockReturnValue({ quota: { ...quota, unlimited: true } })
  rerender(<QuotaMeter />)
  expect(screen.getByText('AI 额度无限')).toBeInTheDocument()
})
