import { expect, it, vi } from 'vitest'
import { deferred } from '../../../../../../tests/support/vitest/deferred'
import type { SubmissionCleanupOutcome, WorkflowPorts } from '../ports'
import { createSubmissionCleanup } from '../submission-cleanup'

function setup() {
  const scope = { userId: 'owner', generation: 1 }
  const cleanup = vi.fn<WorkflowPorts['cleanupDeletedSubmissionFiles']>()
  const current = vi.fn(() => true)
  const guard = vi.fn()

  const commands = createSubmissionCleanup({
    cleanupDeletedSubmissionFiles: cleanup,
    createTrackerAccountGuard: () => guard,
    isTrackerAccountScopeCurrent: current,
  })

  return { ...commands, scope, cleanup, current, guard }
}

it('同一账号合并在途请求，续批由服务端完成', async () => {
  const { scope, cleanup, guard, afterDeletion } = setup()

  cleanup.mockResolvedValueOnce('cleared')

  const result = afterDeletion(scope)

  expect(afterDeletion(scope)).toBe(result)
  await expect(result).resolves.toBe('cleared')

  expect(cleanup.mock.calls).toEqual([['owner', guard]])
})

it('清理过程中又删除了岗位，在空队列回执后再核实一次', async () => {
  const { scope, cleanup, onVisit, afterDeletion } = setup()
  const pending = deferred<SubmissionCleanupOutcome>()

  cleanup.mockReturnValueOnce(pending.promise).mockResolvedValueOnce('cleared')

  const result = onVisit(scope, true)

  await Promise.resolve()
  expect(cleanup).toHaveBeenCalledOnce()
  expect(afterDeletion(scope)).toBe(result)
  pending.resolve('cleared')
  await expect(result).resolves.toBe('cleared')
  expect(cleanup).toHaveBeenCalledTimes(2)
})

it.each(['pending', 'unknown'] as const)(
  '清理返回 %s 时停止，重回页面后接续',
  async (outcome) => {
    const { scope, cleanup, onVisit, endVisit } = setup()

    cleanup.mockResolvedValueOnce(outcome).mockResolvedValueOnce('cleared')
    expect(onVisit(scope, undefined)).toBeUndefined()
    expect(onVisit(scope, false)).toBeUndefined()
    await expect(onVisit(scope, true)).resolves.toBe(outcome)
    expect(onVisit(scope, true)).toBeUndefined()
    expect(cleanup).toHaveBeenCalledOnce()
    endVisit()
    await expect(onVisit(scope, true)).resolves.toBe('cleared')
    expect(cleanup).toHaveBeenCalledTimes(2)
  },
)

it('异常结束后可重新接续', async () => {
  const { scope, cleanup, afterDeletion } = setup()

  cleanup.mockResolvedValue('pending').mockRejectedValueOnce(Error('离线'))
  await expect(afterDeletion(scope)).resolves.toBe('unknown')
  expect(cleanup).toHaveBeenCalledOnce()
  await expect(afterDeletion(scope)).resolves.toBe('pending')
  expect(cleanup).toHaveBeenCalledTimes(2)
})

it('账号代次失效后忽略旧账号回执', async () => {
  const { scope, current, cleanup, afterDeletion } = setup()

  cleanup.mockImplementationOnce(async () => {
    current.mockReturnValue(false)

    return 'cleared'
  })

  await expect(afterDeletion(scope)).resolves.toBe('unknown')
  expect(afterDeletion(scope)).toBeUndefined()
  expect(cleanup).toHaveBeenCalledOnce()
})
