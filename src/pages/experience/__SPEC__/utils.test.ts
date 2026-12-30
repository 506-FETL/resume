import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { pageKey, metadataKey } from '@/modules/experience/store/pages'
import { afterEach, test, expect } from 'vitest'
import { getExperienceListSource, groupArchiveMonths } from '../utils'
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

const query = { query: '面试', offset: 0, filter: 'all' as const }
const key = pageKey('owner', '面试', 0)
const page = { items: [source], total: 1, hasMore: false }

afterEach(() => client.clear())

test('列表未过期时只使用当前查询中的目标，按分类读取独立结果', () => {
  const state = { ownerId: 'owner' }

  client.setQueryData(key, page)

  expect(getExperienceListSource(state, query, null)).toBeUndefined()
  expect(getExperienceListSource(state, query, 'unknown')).toBeUndefined()
  expect(getExperienceListSource(state, query, 'a')).toBe(source)

  expect(
    getExperienceListSource(state, { ...query, filter: 'paste' }, 'a'),
  ).toBeUndefined()

  client.setQueryData(pageKey('owner', '面试', 0, 'paste'), page)

  expect(
    getExperienceListSource(state, { ...query, filter: 'paste' }, 'a'),
  ).toBe(source)

  expect(
    getExperienceListSource(state, { ...query, filter: 'files' }, 'a'),
  ).toBeUndefined()
})

test('搜索缓存过期只允许使用版本号和时间仍一致的资料', () => {
  const stale = { ownerId: 'owner' }

  client.setQueryData(key, page)
  client.invalidateQueries({ queryKey: key })

  expect(getExperienceListSource(stale, query, 'a')).toBeUndefined()

  function lookup(next: ExperienceSource) {
    client.setQueryData(metadataKey('owner', 'a'), next)

    return getExperienceListSource(stale, query, 'a')
  }

  expect(lookup({ ...source })).toBe(source)
  expect(lookup({ ...source, currentVersionId: 'new' })).toBeUndefined()

  expect(
    lookup({ ...source, updatedAt: '2026-11-02T09:00:00' }),
  ).toBeUndefined()
})

test('月份标题区分不同年份，同月按服务端顺序展示', () => {
  const second = { ...source, id: 'b' }
  const older = { ...source, id: 'c', updatedAt: '2025-11-30T21:00:00' }

  expect(groupArchiveMonths([])).toEqual([])

  expect(groupArchiveMonths([source, second, older])).toEqual([
    { year: 2026, month: 11, sources: [source, second] },
    { year: 2025, month: 11, sources: [older] },
  ])
})
