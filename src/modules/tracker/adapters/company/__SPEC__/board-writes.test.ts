import { expect, it, vi } from 'vitest'
import {
  db,
  notify,
  reject,
  result,
} from '@/lib/transport/supabase/__SPEC__/query-client'
import { WorkflowRevisionConflict } from '../../../contracts/errors'
import { job } from '../../../domain/process/__SPEC__/job'
import { boardPlacement } from '../../../domain/process/board-order'
import { moveTrackerJob } from '../move-job'
import { reopenTrackerProcess, updateCompany } from '../mutations'
import { getTrackerJobPage } from '../tracker-pages'
import {
  listTrackerCompanies,
  updateCompanyLogo,
} from '../../tracker-companies'

const current = job('job', {
  user_id: 'owner',
  workflow_revision: 4,
  board_rank: '5000000000000000.1234',
})

const next = job('next', { board_rank: '5000000000000000.1235' })
const placement = boardPlacement(current, [next], 0)
const guard = vi.fn()

it('跨列落库同时提交流程修订与真实落点，只通知本账户一次', async () => {
  const patch = { status: 'assessment' as const, activities: [] }
  const rank = '5000000000000000.1236'

  result({ ...patch, board_rank: rank, workflow_revision: 5 })

  await expect(
    moveTrackerJob(
      current,
      placement,
      { ...patch, board_rank: placement.rank },
      guard,
    ),
  ).resolves.toMatchObject({ ...patch, board_rank: rank, workflow_revision: 5 })

  expect(db.rpc).toHaveBeenCalledWith('move_tracker_job', {
    p_job_id: 'job',
    p_target: 'assessment',
    p_patch: patch,
    p_placement: {
      source: 'applied',
      beforeId: 'next',
      afterId: null,
      expectedRank: current.board_rank,
      expectedUpdatedAt: current.updated_at,
      expectedWorkflowRevision: 4,
    },
  })

  expect(db.select.mock.calls[0][0]).toContain('workflow_revision')
  expect(guard.mock.calls).toEqual([['owner'], ['owner']])
  expect(notify.mock.calls).toEqual([['owner', 'jobs']])
})

it('同列排序无需加载流程，冲突时保留原始错误类别，两种路径均不通知工作台', async () => {
  const card = { ...current, workflowLoaded: false }

  result({ board_rank: placement.rank })
  await moveTrackerJob(card, placement, { board_rank: placement.rank }, guard)

  expect(db.rpc).toHaveBeenCalledWith(
    'move_tracker_job',
    expect.objectContaining({ p_patch: null }),
  )

  expect(db.select.mock.calls[0][0]).not.toContain('workflow_revision')

  await expect(
    moveTrackerJob(card, placement, { status: 'interview' }, guard),
  ).rejects.toBeInstanceOf(WorkflowRevisionConflict)

  expect(db.rpc).toHaveBeenCalledTimes(1)
  reject('workflow_revision_conflict')

  await expect(
    moveTrackerJob(current, placement, { status: 'interview' }, guard),
  ).rejects.toBeInstanceOf(WorkflowRevisionConflict)

  reject('tracker_board_conflict')

  await expect(
    moveTrackerJob(current, placement, { board_rank: placement.rank }, guard),
  ).rejects.toThrow('卡片位置已变化')

  expect(notify).not.toHaveBeenCalled()
})

it('看板恢复沿用确认时的修订和归档状态，缺少原职位不能退回普通恢复', async () => {
  const ended = { ...current, status: 'rejected' as const }

  const input = {
    jobId: ended.id,
    target: 'screen' as const,
    eventId: 'event',
    date: '2026-02-14',
    reason: '恢复',
    expectedRevision: 3,
    expectedArchived: true,
    placement: boardPlacement(ended, [], 0),
  }

  await expect(reopenTrackerProcess(input, guard)).rejects.toThrow('职位位置')
  expect(db.rpc).not.toHaveBeenCalled()

  result({ ...current, status: 'screen', workflow_revision: 5 })
  await reopenTrackerProcess(input, guard, ended)

  expect(db.rpc).toHaveBeenCalledWith('reopen_tracker_job_at', {
    p_job_id: input.jobId,
    p_target: input.target,
    p_date: input.date,
    p_reason: input.reason,
    p_event_id: input.eventId,
    p_placement: expect.objectContaining({
      source: 'rejected',
      expectedRank: current.board_rank,
      expectedWorkflowRevision: 3,
      expectedArchived: true,
    }),
  })

  expect(db.select.mock.calls[0][0]).toContain('board_rank')
  expect(notify.mock.calls).toEqual([['owner', 'jobs']])
})

it('归档回读数据库排序值，看板续页保留十进制游标', async () => {
  const rank = '5000000000000000.1234000000000000001'

  result({ archived: true, board_rank: rank })

  await expect(
    updateCompany('job', { archived: true }, guard, current),
  ).resolves.toMatchObject({ archived: true, board_rank: rank })

  expect(db.select.mock.calls[0][0]).toContain('board_rank')
  result([])

  await getTrackerJobPage(true, true, 12, current.status, {
    id: current.id,
    time: current.updated_at,
    created: current.created_at,
    status: current.status,
    rank,
  })

  expect(db.rpc).toHaveBeenLastCalledWith(
    'get_tracker_job_page',
    expect.objectContaining({ p_filters: { cursorRank: rank } }),
  )
})

it('公司候选带标志，更新后只接受所选标志和按职位返回的时间戳', async () => {
  const logo = 'domain:example.org'
  const receipt = { logo, changes: { job: current.updated_at } }

  result([{ id: 'company', name: 'Example', logo }])
  await listTrackerCompanies('owner', 0, 10)
  expect(db.select).toHaveBeenCalledWith('id,name,logo')
  result(receipt)
  await expect(updateCompanyLogo('company', logo)).resolves.toEqual(receipt)

  expect(db.rpc).toHaveBeenCalledWith('update_tracker_company_logo', {
    p_company_id: 'company',
    p_logo: logo,
  })

  for (const response of [
    { logo: 'none', changes: {} },
    { logo, changes: [] },
    { logo, changes: { job: null } },
  ]) {
    result(response)
    await expect(updateCompanyLogo('company', logo)).rejects.toThrow('未能确认')
  }
})
