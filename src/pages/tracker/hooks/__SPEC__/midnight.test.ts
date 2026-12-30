// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { followUpPeriod } from '@/modules/tracker/contracts/follow-up'
import store from '../../store'
import { useTrackerJobs } from '../use-tracker-jobs'

vi.mock('../../lib/preload-view', () => ({
  preloadTrackerView: async () => undefined,
}))

it('岗位列表跨午夜不会自动重置当前分页', async () => {
  const now = new Date(2026, 11, 30, 23, 59, 59)
  const previous = store.getState()
  const reloadJobs = vi.fn(async () => undefined)

  vi.useFakeTimers()
  vi.setSystemTime(now)

  store.setState({
    accountScope: { userId: 'owner' },
    queryPeriod: followUpPeriod(now),
    loading: false,
    ensureJobsView: async () => undefined,
    reloadJobs,
  })

  const view = renderHook(() => useTrackerJobs('list'))

  try {
    await act(() => vi.advanceTimersByTimeAsync(999))
    expect(reloadJobs).not.toHaveBeenCalled()
    await act(() => vi.advanceTimersByTimeAsync(1))
    expect(reloadJobs).not.toHaveBeenCalled()

    await act(async () => {
      await view.result.current.reload()
    })

    expect(reloadJobs).toHaveBeenCalledOnce()
  } finally {
    view.unmount()
    store.setState(previous, true)
    vi.useRealTimers()
  }
})
