// @vitest-environment jsdom
import { beforeEach, afterEach, expect, test, vi } from 'vitest'
import user, { type SupabaseUser } from '@/modules/identity/store'
import { workflowCommands } from '@/modules/tracker/adapters/jobs-service'
import { job } from './jobs'
import store from '..'

vi.mock('@/modules/tracker/adapters/jobs-service', () => ({
  workflowCommands: { updateCompany: vi.fn() },
  workflowReads: {
    getTrackerJobCounts: vi.fn(async () => ({
      active: {},
      archived: {},
      pendingByStage: {},
    })),
  },
}))

const update = vi.mocked(workflowCommands.updateCompany)

beforeEach(() => {
  update.mockReset()
  user.getState().setCurrentUser({ id: 'account' } as SupabaseUser)
})

afterEach(() => {
  user.getState().setCurrentUser(null)
  store.setState(store.getInitialState(), true)
  vi.useRealTimers()
})

test.each([
  [-480, '2026-12-21T15:59:59.000Z', '2026-12-21'],
  [-480, '2026-12-21T16:00:00.000Z', '2026-12-22'],
  [480, '2026-12-22T07:59:59.000Z', '2026-12-21'],
  [480, '2026-12-22T08:00:00.000Z', '2026-12-22'],
] as const)(
  '按时差 %i 的自然日记录阶段，活动保留 %s',
  async (offset, at, day) => {
    vi.useFakeTimers({ toFake: ['Date'] }).setSystemTime(new Date(at))

    const zone = vi
      .spyOn(Date.prototype, 'getTimezoneOffset')
      .mockReturnValue(offset)

    try {
      store
        .getState()
        .prependJob(
          job('local', { has_submission: true }),
          store.getState().accountScope,
        )

      update.mockImplementation(async (id, patch) => job(id, patch))
      await store.getState().changeJobStatus('local', 'applied')

      const patch = update.mock.calls[0][1]

      expect(patch.stage_details).toContainEqual(
        expect.objectContaining({ stage: 'applied', start_date: day }),
      )

      expect(patch.activities?.at(-1)?.at).toEqual(at)
    } finally {
      zone.mockRestore()
    }
  },
)
