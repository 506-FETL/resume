import { expect, test, vi } from 'vitest'
import {
  SubmissionSaveError,
  WorkflowRevisionConflict,
} from '../../../contracts/errors'
import type { JobSubmission } from '../../../contracts/submissions'
import { boardPlacement } from '../../../domain/process/board-order'
import { job } from '../../../domain/process/__SPEC__/job'
import { SubmissionRefreshError } from '../../workflow/errors'
import { jobChanges } from '../../changes'
import { id, now, scope, setup } from './workflow-setup'

const record: JobSubmission = {
  id: 'event-id',
  job_id: id,
  user_id: scope.userId,
  is_primary: true,
  submitted_on: null,
  channel: null,
  note: null,
  created_at: now.toISOString(),
  supplemented_at: null,
  jd_updated_at: null,
  material_kind: 'pending',
  resume_id: null,
  version_id: null,
  file_name: null,
  file_mime: null,
  file_size: null,
}

function prepareSubmission(status: 'saved' | 'interview' = 'saved') {
  const actions = setup({
    status,
    board_rank: '2048',
    has_submission: false,
    workflowLoaded: status !== 'saved',
  })

  const saved = job(id, {
    status: status === 'saved' ? 'applied' : status,
    workflow_revision: 5,
    board_rank: '4096',
    has_submission: true,
    primary_submission_id: record.id,
  })

  actions.getCompanyProgressById.mockResolvedValue(saved)
  actions.recordJobSubmission.mockResolvedValue(record)

  const placement = boardPlacement(actions.current(), [], 0)

  return {
    ...actions,
    apply: () => actions.changeJobStatus(id, 'applied', {}, placement),
  }
}

test('看板首次投递回执丢失只查本次编号，确认后读取一次流程并通知工作台', async () => {
  const actions = prepareSubmission()
  const notify = vi.fn()
  const unsubscribe = jobChanges.subscribe(notify)

  actions.recordJobSubmission.mockRejectedValueOnce(
    new SubmissionSaveError('回执丢失', 'unknown'),
  )

  actions.listJobSubmissions.mockResolvedValueOnce([record])

  try {
    await actions.apply()

    expect(actions.recordJobSubmission).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        id: record.id,
        expectedWorkflowRevision: 4,
        submittedOn: null,
        materialKind: 'pending',
        boardPlacement: expect.objectContaining({
          source: 'saved',
          expectedRank: '2048',
          expectedWorkflowRevision: 4,
        }),
      }),
      expect.any(Function),
    )

    expect(actions.current()).toMatchObject({
      status: 'applied',
      workflowLoaded: true,
      board_rank: '4096',
      workflow_revision: 5,
      has_submission: true,
    })

    expect(actions.getCompanyProgressById).toHaveBeenCalledOnce()
    expect(actions.moveTrackerJob).not.toHaveBeenCalled()
    expect(actions.get().notifySubmissionChanged).toHaveBeenCalledWith(record)
    expect(notify).toHaveBeenCalledExactlyOnceWith(scope.userId)
  } finally {
    unsubscribe()
  }
})

test('投递结果未知时不接纳其他记录，不补发请求或伪造进度', async () => {
  const actions = prepareSubmission()

  actions.recordJobSubmission.mockRejectedValueOnce(
    new SubmissionSaveError('回执丢失', 'unknown'),
  )

  actions.listJobSubmissions.mockResolvedValueOnce([{ ...record, id: 'old' }])

  await expect(actions.apply()).rejects.toThrow('暂时无法确认')
  expect(actions.recordJobSubmission).toHaveBeenCalledOnce()
  expect(actions.getCompanyProgressById).not.toHaveBeenCalled()
  expect(actions.get().notifySubmissionChanged).not.toHaveBeenCalled()
  expect(actions.current().status).toBe('saved')
  expect(actions.get().boardMoves.size).toBe(0)
})

test('投递成功但读回失败时保留已确认记录，重试只读岗位进度', async () => {
  const actions = prepareSubmission()

  actions.getCompanyProgressById.mockRejectedValueOnce(new Error('读取失败'))
  await expect(actions.apply()).rejects.toBeInstanceOf(SubmissionRefreshError)
  expect(actions.get().notifySubmissionChanged).toHaveBeenCalledWith(record)
  await actions.refreshSubmissionJob(id)
  expect(actions.current().status).toBe('applied')
  expect(actions.recordJobSubmission).toHaveBeenCalledOnce()
  expect(actions.listJobSubmissions).not.toHaveBeenCalled()
  expect(actions.getCompanyProgressById).toHaveBeenCalledTimes(2)
})

test('从面试补记投递后按新修订保存落点，未知投递日留空', async () => {
  const actions = prepareSubmission('interview')

  actions.moveTrackerJob.mockImplementationOnce(async (row, _, patch) => ({
    ...row,
    ...patch,
    workflow_revision: 6,
  }))

  await actions.apply()

  expect(
    actions.recordJobSubmission.mock.calls[0][0].boardPlacement,
  ).toBeUndefined()

  expect(actions.moveTrackerJob.mock.calls[0][0]).toMatchObject({
    status: 'interview',
    board_rank: '4096',
    workflow_revision: 5,
  })

  expect(actions.current()).toMatchObject({
    workflow_revision: 6,
    status: 'applied',
  })

  expect(actions.current().stage_details).toContainEqual(
    expect.objectContaining({ stage: 'applied', start_date: null }),
  )
})

test('拖动后读取到其他窗口的新修订不能沿用原卡片推进', async () => {
  const actions = setup({ workflowLoaded: false })
  const placement = boardPlacement(actions.current(), [], 0)

  actions.getCompanyProgressById.mockResolvedValueOnce(
    job(id, { workflow_revision: 5 }),
  )

  await expect(
    actions.changeJobStatus(id, 'screen', {}, placement),
  ).rejects.toBeInstanceOf(WorkflowRevisionConflict)

  expect(actions.moveTrackerJob).not.toHaveBeenCalled()
  expect(actions.get().boardMoves.size).toBe(0)
  expect(actions.current().workflow_revision).toBe(5)
})

test('拖动前笔记已在保存时复用这次回执，连拖按上一步修订推进', async () => {
  const actions = setup()
  const pending = actions.holdNextSave()

  actions.editStageContent(id, 'applied', { notes: '笔记' }, true)
  await pending.started

  actions.moveTrackerJob.mockImplementation(async (row, _, patch) => ({
    ...row,
    ...patch,
    workflow_revision: row.workflow_revision! + 1,
  }))

  const placement = boardPlacement(actions.current(), [], 0)
  const first = actions.changeJobStatus(id, 'screen', {}, placement)

  const second = actions.changeJobStatus(
    id,
    'interview',
    {},
    { ...placement, source: 'screen' },
  )

  expect(actions.get().boardMoves.get(id)?.status).toBe('interview')
  pending.resolve()
  await Promise.all([first, second])

  expect(actions.updateCompany).toHaveBeenCalledOnce()

  expect(
    actions.moveTrackerJob.mock.calls.map(([row]) => row.workflow_revision),
  ).toEqual([5, 6])

  expect(actions.current().workflow_revision).toBe(7)

  expect(actions.current().stage_details).toContainEqual(
    expect.objectContaining({ stage: 'applied', notes: '笔记' }),
  )
})
