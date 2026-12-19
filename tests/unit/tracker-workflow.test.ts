import { expect, test } from 'vitest'
import type { InterviewSubStage, StageDetail } from '@/features/tracker/types'
import {
  getApplicationStageProgress,
  getEndedApplicationStage,
  normalizeInterviewSubStages,
  normalizeJobWorkflow,
  transitionJobWorkflow,
  type JobWorkflow,
} from '@/features/tracker/workflow'

function stage(
  stage: StageDetail['stage'],
  status: StageDetail['status'],
): StageDetail {
  return { stage, status, start_date: null, notes: '' }
}

const applied: JobWorkflow = {
  status: 'applied',
  stage_details: [
    {
      ...stage('applied', '进行中'),
      start_date: '2026-01-02',
      notes: '已发简历',
    },
  ],
  interview_sub_stages: [],
}

const date = '2026-01-10'

const saved: JobWorkflow = {
  status: 'saved',
  stage_details: [stage('saved', '进行中')],
  interview_sub_stages: [],
}

test.each(['assessment', 'screen', 'written', 'interview', 'offer'] as const)(
  '从已保存直接到 %s 只推断投递，不填日期或补造其他经历',
  (status) => {
    const job = transitionJobWorkflow(saved, status, date)
    const progress = getApplicationStageProgress(job)

    expect(progress.slice(0, 2)).toEqual(['completed', 'completed'])
    expect(progress.filter((value) => value === 'completed')).toHaveLength(2)
    expect(job.stage_details).toContainEqual(stage('applied', '待处理'))
    expect(job.activities).toBeUndefined()

    expect(getApplicationStageProgress(normalizeJobWorkflow(job))).toEqual(
      progress,
    )
  },
)

test('直接结束不推断投递，实际进入后续流程再结束保留投递勾选', () => {
  const ended = transitionJobWorkflow(saved, 'rejected', date)
  const interview = transitionJobWorkflow(saved, 'interview', date)
  const back = transitionJobWorkflow(interview, 'saved', date)
  const closed = transitionJobWorkflow(back, 'rejected', date)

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

test('跳到面试不补造中间阶段，回退再推进保留原日期和备注', () => {
  const interview = transitionJobWorkflow(applied, 'interview', date)

  expect(getApplicationStageProgress(interview)).toEqual([
    'skipped',
    'completed',
    'skipped',
    'skipped',
    'skipped',
    'active',
  ])

  expect(
    interview.stage_details.find((item) => item.stage === 'written'),
  ).toMatchObject({
    status: '待处理',
    start_date: null,
  })

  const back = transitionJobWorkflow(interview, 'applied', '2026-01-12')

  expect(back.stage_details).toContainEqual(applied.stage_details[0])

  expect(getApplicationStageProgress(back)).toEqual([
    'skipped',
    'active',
    'inactive',
    'inactive',
    'inactive',
    'inactive',
  ])

  expect(transitionJobWorkflow(back, 'interview', '2026-01-15')).toEqual(
    interview,
  )

  expect(applied.stage_details).toHaveLength(1)
})

test('从投递直接录用后改为结束，两种终态都保留真实来源', () => {
  const offer = transitionJobWorkflow(applied, 'offer', date)

  expect(offer.stage_details).toContainEqual(
    expect.objectContaining({
      stage: 'offer',
      status: '已完成',
      source_stage: 'applied',
      start_date: date,
    }),
  )

  const ended = transitionJobWorkflow(offer, 'rejected', '2026-01-14')

  expect(getEndedApplicationStage(ended)).toBe('applied')

  expect(
    ended.stage_details
      .filter((item) => item.status === '已拒绝')
      .map((item) => item.stage),
  ).toEqual(['applied', 'rejected'])

  expect(getApplicationStageProgress(ended)).toEqual([
    'skipped',
    'completed',
    'skipped',
    'skipped',
    'skipped',
    'skipped',
  ])

  expect(transitionJobWorkflow(ended, 'rejected', '2026-01-16')).toEqual(ended)
})

const legacy: JobWorkflow = {
  status: 'rejected',
  stage_details: [
    stage('applied', '已完成'),
    stage('written', '已拒绝'),
    stage('interview', '已拒绝'),
  ],
  interview_sub_stages: [],
}

test('旧数据多个阶段同时标红时，保留已完成的记录，不猜测结束阶段', () => {
  const result = normalizeJobWorkflow(legacy)

  expect(getEndedApplicationStage(legacy)).toBeNull()

  expect(
    result.stage_details.filter((item) => item.status === '已拒绝'),
  ).toEqual([])

  expect(result.stage_details).toContainEqual(stage('applied', '已完成'))

  expect(
    getEndedApplicationStage({
      ...legacy,
      stage_details: [stage('screen', '进行中')],
    }),
  ).toBe('screen')

  expect(
    getEndedApplicationStage({
      ...legacy,
      stage_details: [stage('written', '已拒绝')],
    }),
  ).toBe('written')
})

test('旧记录从状态变更恢复结束来源，忽略普通备注和明确标为未知的来源', () => {
  const job: JobWorkflow = {
    ...legacy,
    activities: [
      { id: '1', at: date, type: 'status_change', label: '推进到「筛选中」' },
      {
        id: '2',
        at: date,
        type: 'status_change',
        label: '已结束',
        note: '结束于：笔试中',
      },
      { id: '3', at: date, type: 'note', label: '推进到「面试中」' },
    ],
  }

  expect(getEndedApplicationStage(job)).toBe('written')

  expect(getApplicationStageProgress(job)).toEqual([
    'skipped',
    'completed',
    'skipped',
    'completed',
    'completed',
    'skipped',
  ])

  expect(
    getEndedApplicationStage({
      ...job,
      stage_details: [
        ...job.stage_details,
        { ...stage('rejected', '已拒绝'), source_stage: null },
      ],
    }),
  ).toBeNull()
})

const round: InterviewSubStage = {
  id: 'first',
  label: '一面',
  order: 1,
  start_date: date,
  status: '待处理',
  notes: '',
}

test('面试轮次按顺序号稳定排列，日期早晚不改变最后一轮，历史结果保留', () => {
  const rounds: InterviewSubStage[] = [
    round,
    { ...round, id: 'second', start_date: '2026-01-01' },
    { ...round, id: 'previous', order: 0, status: '已拒绝', is_history: true },
  ]

  const current = normalizeInterviewSubStages('interview', rounds)

  expect(current.map((item) => [item.id, item.status])).toEqual([
    ['previous', '已拒绝'],
    ['first', '已完成'],
    ['second', '进行中'],
  ])

  expect(
    normalizeInterviewSubStages('rejected', rounds).map((item) => item.status),
  ).toEqual(['已拒绝', '已完成', '已拒绝'])

  expect(
    normalizeInterviewSubStages('offer', rounds).map((item) => item.status),
  ).toEqual(['已拒绝', '已完成', '已完成'])

  expect(rounds[0]).toEqual(round)
})

test('从已结束的面试恢复时仅追加一轮，原轮次和备注保持不变', () => {
  const previous: InterviewSubStage = {
    ...round,
    status: '已拒绝',
    notes: '保留意见',
    is_history: true,
  }

  const job: JobWorkflow = {
    ...legacy,
    stage_details: [stage('interview', '已拒绝')],
    interview_sub_stages: [previous],
  }

  const resumed = transitionJobWorkflow(job, 'interview', date)

  expect(resumed.interview_sub_stages).toEqual([
    previous,
    expect.objectContaining({ status: '进行中', start_date: date, order: 2 }),
  ])

  expect(resumed.interview_sub_stages[1].id).not.toBe(previous.id)
  expect(transitionJobWorkflow(resumed, 'interview', date)).toEqual(resumed)
})
