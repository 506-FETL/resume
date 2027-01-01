import { test, expect } from 'vitest'
import { groupArchiveMonths } from '../utils'
import type { ExperienceSource } from '@/modules/experience/contracts/types'

const source: ExperienceSource = {
  id: 'a',
  name: '面试记录',
  kind: 'paste',
  status: 'ready',
  createdAt: '2026-01-01T10:00:00',
  updatedAt: '2026-11-01T10:00:00',
  currentVersionId: 'one',
  previewText: '第一版',
}

test('月份标题区分不同年份，同月按服务端顺序展示', () => {
  const second = { ...source, id: 'b' }
  const older = { ...source, id: 'c', updatedAt: '2025-11-30T21:00:00' }

  expect(groupArchiveMonths([])).toEqual([])

  expect(groupArchiveMonths([source, second, older])).toEqual([
    { year: 2026, month: 11, sources: [source, second] },
    { year: 2025, month: 11, sources: [older] },
  ])
})
