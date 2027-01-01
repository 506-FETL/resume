import { expect, test } from 'vitest'
import { describeOverview } from '../statistics'

test('筛选只改变当前范围，回复率按全部有投递记录的岗位计算', () => {
  const history = { historicalApplied: 3, responded: 2, archivedTotal: 1 }

  const counts = {
    ...history,
    active: { applied: 1 },
    archived: { offer: 1 },
    pending: 1,
    pendingByStage: { applied: 1 },
  }

  expect(
    describeOverview(counts, history, false, null, null).stats,
  ).toMatchObject({
    total: 1,
    applied: 1,
    pending: 1,
    responseRate: 67,
  })

  expect(
    describeOverview(counts, history, true, null, null).stats,
  ).toMatchObject({
    total: 1,
    offer: 1,
    pending: 0,
    responseRate: 67,
  })
})

test('看板筛选保留阶段总数，待办按阶段单独计数且不包含归档岗位', () => {
  const history = {
    historicalApplied: 0,
    responded: 0,
    archivedTotal: 1,
  }

  const counts = {
    ...history,
    active: { applied: 2, offer: 1 },
    archived: { applied: 1 },
    pending: 1,
    pendingByStage: { applied: 1 },
  }

  expect(
    describeOverview(counts, history, false, null, 'pending'),
  ).toMatchObject({
    stageCounts: { applied: 2, offer: 1 },
    visibleStageCounts: { applied: 1, offer: 0 },
    stats: { pending: 1, total: 3, responseRate: 0 },
  })

  expect(
    describeOverview(counts, history, true, null, 'pending'),
  ).toMatchObject({
    visibleStageCounts: { applied: 0 },
    stats: { pending: 0, total: 1 },
  })

  expect(
    describeOverview(counts, history, false, 'offer', null).visibleStageCounts,
  ).toEqual({ applied: 0, offer: 1 })

  expect(
    describeOverview(counts, history, false, null, 'applied')
      .visibleStageCounts,
  ).toEqual({ applied: 2, offer: 0 })
})
