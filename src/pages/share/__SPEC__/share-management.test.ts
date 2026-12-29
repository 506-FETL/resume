import { expect, it } from 'vitest'
import { formatShareVersionSource } from '@/modules/share/flows/presentation'
import { getShareStart } from '../start'

const empty = {
  searchKeyword: '',
  pageKeyword: '',
  statusFilter: 'all' as const,
  resumeFilters: [],
  pageNumber: 1,
  pageShares: [],
  pageLoaded: true,
  pageError: null,
  statsError: null,
  pageStats: {
    hasResumes: false,
    overview: { total: 0, active: 0, views: 0 },
    counts: { all: 0, active: 0, inactive: 0, expired: 0, archived: 0 },
    nextExpiry: null,
  },
}

it('只有确认空账户后才隐藏管理入口，并按是否有简历区分操作', () => {
  expect(getShareStart(empty)).toBe('resume')

  expect(
    getShareStart({
      ...empty,
      pageStats: { ...empty.pageStats, hasResumes: true },
    }),
  ).toBe('create')

  expect(getShareStart({ ...empty, pageStats: null })).toBeNull()
  expect(getShareStart({ ...empty, pageLoaded: false })).toBeNull()
  expect(getShareStart({ ...empty, statsError: '失败' })).toBeNull()
  expect(getShareStart({ ...empty, pageError: '失败' })).toBeNull()
  expect(getShareStart({ ...empty, searchKeyword: '研发' })).toBeNull()
  expect(getShareStart({ ...empty, statusFilter: 'archived' })).toBeNull()

  expect(
    getShareStart({
      ...empty,
      pageStats: {
        ...empty.pageStats,
        overview: { ...empty.pageStats.overview, total: 2 },
      },
    }),
  ).toBeNull()
})

it('分享版本按保存后的可见结果命名，保留历史版本号', () => {
  expect(formatShareVersionSource({ kind: 'current' })).toBe('随编辑更新')

  expect(
    formatShareVersionSource({
      kind: 'history',
      versionNo: 3,
      versionLabel: '投递版',
      versionId: 91,
      versionCreatedAt: '2026-12-12',
    }),
  ).toBe('固定版本 · V3 · 投递版')
})
