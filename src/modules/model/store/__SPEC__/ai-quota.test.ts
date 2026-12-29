import { beforeEach, expect, it, vi } from 'vitest'
import { deferred } from '../../../../../tests/support/vitest/deferred'
import type { AiQuota } from '@/modules/model/contracts/quota'
import { getAiQuota } from '@/modules/model/adapters/client'
import quotaStore, {
  applyAiQuotaReservation,
  captureAiQuotaIdentity,
  refetchAiQuota,
  setQuotaOwner,
} from '@/modules/model/store/ai-quota'

vi.mock('@/modules/model/adapters/client', () => ({ getAiQuota: vi.fn() }))

const read = vi.mocked(getAiQuota)

function balance(remaining: number): AiQuota {
  return {
    dailyLimit: 50,
    remaining,
    usedToday: 50 - remaining,
    unlimited: false,
    lastResetDate: '2026-12-22',
    quotaDate: '2026-12-22',
    plan: 'free',
    resetAt: '2026-12-23T00:00:00Z',
  }
}

beforeEach(() => {
  read.mockReset()
  setQuotaOwner(null)
  setQuotaOwner('a')
})

it.each(['success', 'failure'])(
  '旧额度读取晚到（%s）时保留预留余额与加载状态',
  async (outcome) => {
    const pending = deferred<AiQuota>()

    read.mockReturnValueOnce(pending.promise)
    quotaStore.setState({ quota: balance(50) })

    const task = refetchAiQuota()

    expect(refetchAiQuota()).toBe(task)
    applyAiQuotaReservation(balance(45), captureAiQuotaIdentity('a'))

    if (outcome === 'success') pending.resolve(balance(50))
    else pending.reject(new Error('offline'))

    await task

    expect(quotaStore.getState()).toMatchObject({
      quota: balance(45),
      loading: false,
      hasFetched: true,
      error: null,
    })

    expect(read).toHaveBeenCalledTimes(1)
  },
)

it('同账户预留回执乱序时只相信后续服务端读取，并允许退款与跨日恢复', async () => {
  quotaStore.setState({ quota: balance(50) })

  const first = captureAiQuotaIdentity('a')
  const newer = captureAiQuotaIdentity('a')
  const authority = deferred<AiQuota>()

  read.mockReturnValueOnce(authority.promise)
  applyAiQuotaReservation(balance(40), newer)
  setQuotaOwner('a')
  applyAiQuotaReservation(balance(45), first)
  expect(quotaStore.getState().quota).toEqual(balance(40))
  authority.resolve(balance(43))
  await refetchAiQuota()
  expect(quotaStore.getState().quota).toEqual(balance(43))

  const reset = {
    ...balance(50),
    quotaDate: '2026-12-23',
    resetAt: '2026-12-24T00:00:00Z',
  }

  read.mockResolvedValueOnce(reset)
  await refetchAiQuota()
  expect(quotaStore.getState().quota).toEqual(reset)
  expect(read).toHaveBeenCalledTimes(2)
})

it('首屏读取与预留交叠时重新取得完整账户信息', async () => {
  const first = deferred<AiQuota>()

  read.mockReturnValueOnce(first.promise).mockResolvedValueOnce(balance(45))

  const task = refetchAiQuota()

  applyAiQuotaReservation(balance(45), captureAiQuotaIdentity('a'))
  await refetchAiQuota()
  first.resolve(balance(50))
  await task
  expect(read).toHaveBeenCalledTimes(2)
  expect(quotaStore.getState().quota).toEqual(balance(45))
})

it('A → B → A 前的预留和查询都不能触发回填，失败仍能重试', async () => {
  const earlier = captureAiQuotaIdentity('a')
  const first = deferred<AiQuota>()

  read
    .mockReturnValueOnce(first.promise)
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(balance(49))

  const task = refetchAiQuota()

  setQuotaOwner('b')
  setQuotaOwner('a')
  applyAiQuotaReservation(balance(42), earlier)
  first.resolve(balance(50))
  await task
  expect(read).toHaveBeenCalledTimes(1)
  expect(quotaStore.getState().quota).toBeNull()
  await refetchAiQuota()
  expect(quotaStore.getState().error).toBe('offline')
  await refetchAiQuota()
  expect(quotaStore.getState().quota).toEqual(balance(49))
})
