import { expect, test } from 'vitest'
import {
  getApplicationStageProgress,
  getEndedApplicationStage,
  normalizeJobWorkflow,
  transitionJobWorkflow,
  type JobWorkflow,
} from '../workflow'

const date = '2026-01-10'
const createRoundId = () => 'resumed-round'

const saved: JobWorkflow = {
  status: 'saved',
  stage_details: [
    { stage: 'saved', status: '进行中', start_date: null, notes: '' },
  ],
  interview_sub_stages: [],
}

test.each(['assessment', 'screen', 'written', 'interview', 'offer'] as const)(
  '从已保存直接到 %s 只推断投递，不填日期或补造其他经历',
  (status) => {
    const job = transitionJobWorkflow(saved, status, date, createRoundId)
    const progress = getApplicationStageProgress(job)

    expect(progress.slice(0, 2)).toEqual(['completed', 'completed'])
    expect(progress.filter((value) => value === 'completed')).toHaveLength(2)

    expect(job.stage_details).toContainEqual({
      stage: 'applied',
      status: '待处理',
      start_date: null,
      notes: '',
    })

    expect(job.activities).toBeUndefined()

    expect(getApplicationStageProgress(normalizeJobWorkflow(job))).toEqual(
      progress,
    )
  },
)

test('直接结束不推断投递，实际进入后续流程再结束保留投递勾选', () => {
  const ended = transitionJobWorkflow(saved, 'rejected', date, createRoundId)

  const interview = transitionJobWorkflow(
    saved,
    'interview',
    date,
    createRoundId,
  )

  const back = transitionJobWorkflow(interview, 'saved', date, createRoundId)
  const closed = transitionJobWorkflow(back, 'rejected', date, createRoundId)

  expect(getApplicationStageProgress(ended)[1]).toBe('skipped')
  expect(getApplicationStageProgress(back)[1]).toBe('inactive')

  expect(getApplicationStageProgress(closed)).toEqual([
    'completed',
    'completed',
    'skipped',
    'skipped',
    'skipped',
    'completed',
  ])

  expect(getEndedApplicationStage(closed)).toBe('saved')

  expect(
    getApplicationStageProgress({ ...ended, has_submission: true })[1],
  ).toBe('completed')
})
