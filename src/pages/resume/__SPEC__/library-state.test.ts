import { describe, expect, it } from 'vitest'
import { isEmptyLibrary } from '@/modules/resume/library/store/selection/empty'

const empty = {
  libraryHasLoaded: true,
  libraryLoading: false,
  libraryError: null,
  libraryItems: [],
  libraryCounts: null,
  libraryCountsError: null,
  libraryTotal: 0,
  filterMode: 'all',
  libraryQuery: '',
  librarySearchInput: '',
} as const

describe('空库的判定', () => {
  it('仅首次完整读取确认总数为零时收起筛选', () => {
    expect(isEmptyLibrary({ ...empty, libraryItems: [] })).toBe(true)
  })

  it('明细已返回且总数明确为零时，统计失败不阻止正式页展示引导', () => {
    const state = { ...empty, libraryItems: [], libraryCountsError: '统计失败' }

    expect(isEmptyLibrary(state)).toBe(true)
    expect(isEmptyLibrary({ ...state, libraryTotal: null })).toBe(false)
    expect(isEmptyLibrary({ ...state, libraryLoading: true })).toBe(false)
  })

  it('刷新保留已核实的空库，身份、条件、结果变动或计数失败仍显示筛选', () => {
    const refreshing = {
      ...empty,
      libraryItems: [],
      libraryLoading: true,
      libraryTotal: null,
      libraryCounts: {
        all: 0,
        cloud: 0,
        local: 0,
        variant: 0,
        roots: 0,
        readyVariants: 0,
        offline: 0,
        pending: 0,
      },
    }

    expect(isEmptyLibrary(refreshing)).toBe(true)
    expect(isEmptyLibrary({ ...refreshing, libraryTotal: 0 })).toBe(true)

    for (const changes of [
      { libraryHasLoaded: false },
      { libraryTotal: 1 },
      { libraryCounts: { ...refreshing.libraryCounts, all: 1 } },
      { libraryCountsError: '统计失败' },
      { libraryError: '明细失败' },
      { libraryQuery: '正在清除' },
      { librarySearchInput: '工作' },
      { filterMode: 'variants' as const },
    ])
      expect(isEmptyLibrary({ ...refreshing, ...changes })).toBe(false)
  })

  it.each([
    { libraryHasLoaded: false },
    { libraryLoading: true },
    { libraryError: 'error' },
    { libraryTotal: null },
    { libraryTotal: 10 },
    { librarySearchInput: '正在输入' },
    { libraryQuery: '无结果' },
    { filterMode: 'variants' as const },
    { filterMode: 'roots' as const },
    {
      libraryItems: [
        { resume_id: 'a', type: 'default' as const, created_at: '2026-12-14' },
      ],
    },
  ])('以下状态保留搜索与筛选 %o', (overrides) => {
    expect(isEmptyLibrary({ ...empty, libraryItems: [], ...overrides })).toBe(
      false,
    )
  })
})
