import { expect, test } from 'vitest'
import type { InterviewSubStage, StageDetail } from '../../../contracts/jobs'
import { suggestedStage } from '../status'
import { job } from './job'
import {
  decideJobTransition,
  getApplicationStageProgress,
  getEndedApplicationStage,
  jobDeletionBatches,
  normalizeInterviewSubStages,
  normalizeJobWorkflow,
  transitionJobWorkflow,
  type JobWorkflow,
} from '../workflow'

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
const createRoundId = () => 'resumed-round'

test('跳到面试不补造中间阶段，回退再推进保留原日期和备注', () => {
  const interview = transitionJobWorkflow(
    applied,
    'interview',
    date,
    createRoundId,
  )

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

  const back = transitionJobWorkflow(
    interview,
    'applied',
    '2026-01-12',
    createRoundId,
  )

  expect(back.stage_details).toContainEqual(applied.stage_details[0])

  expect(getApplicationStageProgress(back)).toEqual([
    'skipped',
    'active',
    'inactive',
    'inactive',
    'inactive',
    'inactive',
  ])

  expect(
    transitionJobWorkflow(back, 'interview', '2026-01-15', createRoundId),
  ).toEqual(interview)

  expect(applied.stage_details).toHaveLength(1)
})

test('从投递直接录用后改为结束，两种终态都保留真实来源', () => {
  const offer = transitionJobWorkflow(applied, 'offer', date, createRoundId)

  expect(offer.stage_details).toContainEqual(
    expect.objectContaining({
      stage: 'offer',
      status: '已完成',
      source_stage: 'applied',
      start_date: date,
    }),
  )

  const ended = transitionJobWorkflow(
    offer,
    'rejected',
    '2026-01-14',
    createRoundId,
  )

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

  expect(
    transitionJobWorkflow(ended, 'rejected', '2026-01-16', createRoundId),
  ).toEqual(ended)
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

  const resumed = transitionJobWorkflow(job, 'interview', date, createRoundId)

  expect(resumed.interview_sub_stages).toEqual([
    previous,
    expect.objectContaining({ status: '进行中', start_date: date, order: 2 }),
  ])

  expect(resumed.interview_sub_stages[1].id).toBe('resumed-round')
  expect(resumed.interview_sub_stages[1].id).not.toBe(previous.id)

  expect(
    transitionJobWorkflow(resumed, 'interview', date, createRoundId),
  ).toEqual(resumed)
})

test('无留档时先记录投递，已结束需明确恢复，面试及终态均不自动推定结果', () => {
  expect(suggestedStage('saved')).toBe('applied')

  expect(decideJobTransition({ status: 'saved' }, 'applied')).toEqual({
    kind: 'record-submission',
  })

  expect(
    decideJobTransition({ status: 'saved', has_submission: true }, 'applied'),
  ).toEqual({ kind: 'change' })

  expect(decideJobTransition({ status: 'rejected' }, 'written')).toEqual({
    kind: 'reopen',
    target: 'written',
  })

  expect(suggestedStage('interview')).toBeNull()
  expect(suggestedStage('rejected')).toBeNull()
  expect(suggestedStage('offer')).toBeNull()
})

test('恢复后再结束，终态之间的纠正不遮盖恢复目标，也不补造中间阶段', () => {
  const resumed: JobWorkflow = {
    ...legacy,
    activities: [
      {
        id: 'resume',
        at: date,
        type: 'workflow_resume',
        label: '恢复流程',
        resume_details: {
          target: 'written',
          source_stage: 'assessment',
          ended_detail: null,
          date,
          history_round_ids: [],
        },
      },
      {
        id: 'end',
        at: date,
        type: 'status_change',
        from_stage: 'offer',
        to_stage: 'rejected',
        label: '面试中',
        note: '结束于：面试中',
      },
    ],
  }

  expect(getEndedApplicationStage(resumed)).toBe('written')

  expect(getApplicationStageProgress(resumed)).toEqual([
    'skipped',
    'completed',
    'completed',
    'skipped',
    'completed',
    'skipped',
  ])

  expect(
    getEndedApplicationStage({
      ...legacy,
      activities: [
        {
          id: 'stop',
          at: date,
          type: 'status_change',
          from_stage: 'screen',
          to_stage: 'rejected',
          label: '结束',
          note: '结束于：面试中',
        },
      ],
    }),
  ).toBe('screen')
})

test('纠正录用结果时以结构化前后态为准，只有缺少字段的旧事件才读取文案', () => {
  const old = {
    id: 'accepted',
    at: date,
    type: 'status_change' as const,
    label: '推进到「已录用」',
    note: '录用于：面试中',
  }

  const correct = (activities: JobWorkflow['activities']) =>
    getEndedApplicationStage(
      transitionJobWorkflow(
        { ...legacy, status: 'offer', activities },
        'rejected',
        date,
        createRoundId,
      ),
    )

  expect(correct([old])).toBe('interview')

  expect(correct([{ ...old, from_stage: 'screen', to_stage: 'offer' }])).toBe(
    'screen',
  )

  expect(
    correct([{ ...old, from_stage: 'written', to_stage: 'interview' }]),
  ).toBeNull()

  expect(correct([])).toBeNull()
})

test('批量删除先处理转岗再处理来源，互相引用时拒绝生成删除批次', () => {
  const origin = job('origin')
  const branch = job('branch', { referred_from_job_id: origin.id })
  const leaf = job('leaf', { referred_from_job_id: branch.id })
  const standalone = job('other')

  expect(jobDeletionBatches([origin, branch, leaf, standalone])).toEqual([
    [leaf, standalone],
    [branch],
    [origin],
  ])

  expect(() =>
    jobDeletionBatches([
      { ...origin, referred_from_job_id: leaf.id },
      branch,
      leaf,
    ]),
  ).toThrow('转岗来源互相引用')
})
