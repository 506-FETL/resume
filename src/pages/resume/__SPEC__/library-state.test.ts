import { describe, expect, it } from 'vitest'
import { isEmptyLibrary } from '../utils'

const empty = {
  libraryHasLoaded: true,
  libraryLoading: false,
  libraryError: null,
  libraryItems: [],
  libraryTotal: 0,
  filterMode: 'all',
  libraryQuery: '',
  librarySearchInput: '',
} as const

describe('空库的判定', () => {
  it('仅首次完整读取确认总数为零时收起筛选', () => {
    expect(isEmptyLibrary({ ...empty, libraryItems: [] })).toBe(true)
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
