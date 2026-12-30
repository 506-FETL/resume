// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from 'vitest'
import { getGithubStars } from '../github-stars'

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }))

vi.mock('@/lib/transport/supabase/client', () => ({ default: { rpc } }))

const data = {
  repo: '506-fetl/resume',
  stars: 14,
  fetched_at: '2026-12-21',
  stale: false,
}

beforeEach(() => {
  localStorage.clear()
  rpc.mockReset().mockResolvedValue({ data })
})

test('导航星标在五分钟内复用公开计数，过期后重新读取', async () => {
  vi.useFakeTimers()

  try {
    expect((await getGithubStars())?.stars).toBe(14)
    expect((await getGithubStars())?.stars).toBe(14)
    expect(rpc).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(300000)
    await getGithubStars()
    expect(rpc).toHaveBeenCalledTimes(2)
  } finally {
    vi.useRealTimers()
  }
})

test('缺失、失败和无效结果都不缓存', async () => {
  rpc
    .mockResolvedValueOnce({ data: null })
    .mockResolvedValueOnce({ error: Error('接口异常') })
    .mockResolvedValueOnce({ data: { ...data, stars: -3 } })

  expect(await getGithubStars()).toBeNull()
  await expect(getGithubStars()).rejects.toThrow()
  expect(await getGithubStars()).toBeNull()
  expect((await getGithubStars())?.stars).toBe(14)
  expect(rpc).toHaveBeenCalledTimes(4)
})

test('只读取展示需要的仓库和计数，零颗星也是有效数据', async () => {
  rpc
    .mockResolvedValueOnce({ data: { repo: 'other', stars: 42 } })
    .mockResolvedValueOnce({ data: { repo: data.repo, stars: 0 } })

  expect(await getGithubStars()).toBeNull()
  expect(await getGithubStars()).toEqual({ stars: 0 })
  expect(await getGithubStars()).toEqual({ stars: 0 })
  expect(rpc).toHaveBeenCalledTimes(2)
})
