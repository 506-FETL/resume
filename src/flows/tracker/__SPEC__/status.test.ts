import { expect, test } from 'vitest'
import {
  APPLICATION_STATUS_ORDER,
  STATUS_LABELS,
} from '@/modules/tracker/domain/process/status'
import {
  APPLICATION_STATUS_CONFIG,
  BOARD_COLUMNS,
} from '../../../modules/tracker/ui/status'

test('看板保留全部状态和原始顺序，历史漏斗仅统计正向进度', () => {
  const stages = [
    'saved',
    'applied',
    'assessment',
    'screen',
    'written',
    'interview',
    'offer',
  ]

  expect(APPLICATION_STATUS_ORDER).toEqual(stages)

  expect(BOARD_COLUMNS.map((column) => column.status)).toEqual([
    ...stages,
    'rejected',
  ])

  expect(BOARD_COLUMNS.map((column) => column.label)).toEqual([
    '已保存',
    '已投递',
    '测评中',
    '筛选中',
    '笔试中',
    '面试中',
    '已录用',
    '已结束',
  ])

  for (const { status, label } of BOARD_COLUMNS) {
    expect(STATUS_LABELS[status]).toBe(label)
    expect(APPLICATION_STATUS_CONFIG[status].label).toBe(label)
  }
})
