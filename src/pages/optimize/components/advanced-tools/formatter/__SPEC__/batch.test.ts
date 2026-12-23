import { normalizeResumeFormData } from '@/modules/resume/contracts/schema/normalize'
import { describe, test, expect } from 'vitest'
import type {
  Finding,
  FindingsGroup,
  Suggestion,
} from '@/modules/optimization/contracts/ats'
import {
  buildBatchOptimizationResult,
  markAppliedSuggestionsAsFixed,
  reviewItems,
  toggleReview,
} from '../utils'
import { isSuggestionReadyToApply } from '@/modules/optimization/domain/ats/result/suggestion-readiness'

const locate = {
  path: 'basics.name',
  sectionLabel: '基本信息',
  fieldLabel: '姓名',
  itemLabel: null,
}

function suggestion(after: string): Suggestion {
  return {
    kind: 'replace_value',
    valueType: 'string',
    before: '林',
    after,
    reason: '核对',
    locate,
    fixed: false,
  }
}

function issue(id: string, ...suggestions: Suggestion[]): Finding {
  return {
    id,
    type: 'text',
    title: '核对姓名',
    locate,
    why: { summary: '', evidence: [] },
    fix: { summary: '', steps: [], suggestions },
  }
}

const resume = normalizeResumeFormData({})

resume.basics.name = '林'

describe('批量应用建议', () => {
  test('冲突不自动选中，换选后只写入用户指定的改法', () => {
    const input: FindingsGroup = {
      high: [issue('a', suggestion('林知秋'))],
      medium: [issue('b', suggestion('林小秋'))],
      low: [issue('c', suggestion('（待补充：真实姓名）'))],
    }

    const items = reviewItems(input, resume)

    expect(items.map((item) => item.conflict)).toEqual([true, true, false])
    expect(items[2].ready).toBe(false)
    expect(buildBatchOptimizationResult(items, []).chosen).toHaveLength(0)

    const selected = toggleReview(items, ['a:0'], items[1], true)

    expect(selected).toEqual(['b:0'])

    const result = buildBatchOptimizationResult(items, selected)

    expect(result.chosen[0].suggestion.after).toBe('林小秋')

    const updated = markAppliedSuggestionsAsFixed(input, result.edits)

    expect(updated.medium[0].fix.suggestions[0].fixed).toBe(true)
    expect(input.medium[0].fix.suggestions[0].fixed).toBe(false)
    expect(reviewItems(updated, resume)).toHaveLength(2)
    expect(() => buildBatchOptimizationResult(items, ['a:0', 'b:0'])).toThrow()
  })

  test('相同修改只写入一次，两个相关问题同时标记完成', () => {
    const data = {
      high: [issue('a', suggestion('林知秋'))],
      medium: [],
      low: [issue('b', suggestion('林知秋'))],
    }

    const items = reviewItems(data, resume)

    const result = buildBatchOptimizationResult(
      items,
      toggleReview(items, [], items[0], true),
    )

    expect(result.chosen).toHaveLength(1)
    expect(Object.keys(result.edits)).toEqual(['a:0', 'b:0'])
  })

  test('补充真实内容不覆盖已处理项', () => {
    const done = { ...suggestion('林知秋'), fixed: true }

    const data = {
      high: [],
      medium: [issue('a', done, suggestion('待补充：姓名'))],
      low: [],
    }

    const items = reviewItems(data, resume, { 'a:1': suggestion('林小秋') })
    const result = buildBatchOptimizationResult(items, ['a:1'])
    const next = markAppliedSuggestionsAsFixed(data, result.edits)

    expect(next.medium[0].fix.suggestions).toEqual([
      done,
      { ...suggestion('林小秋'), fixed: true },
    ])

    expect(reviewItems(next, resume)).toHaveLength(0)
  })

  test('原文已变化时跳过，写入后报告失败时可同步', () => {
    const data = {
      high: [issue('a', suggestion('林小秋'))],
      medium: [],
      low: [],
    }

    const change = (name: string) =>
      reviewItems(data, { ...resume, basics: { ...resume.basics, name } })[0]

    expect(change('新姓名')).toMatchObject({ stale: true, ready: false })
    expect(change('林小秋')).toMatchObject({ synced: true, ready: true })
  })

  test.each(['', '   ', '待补充: 公司', '<p>待补充：实际项目数据</p>'])(
    '不写入空值或占位内容 %s',
    (value) => {
      expect(isSuggestionReadyToApply(suggestion(value))).toBe(false)
    },
  )

  test('待确认的数字、未填完整的经历数组不自动写入', () => {
    expect(
      isSuggestionReadyToApply({
        ...suggestion('40%'),
        requiresUserInput: true,
      }),
    ).toBe(false)

    expect(
      isSuggestionReadyToApply({
        ...suggestion(''),
        before: [],
        valueType: 'object_array',
        after: [{ name: '待补充: 项目名称' }],
      }),
    ).toBe(false)
  })
})
