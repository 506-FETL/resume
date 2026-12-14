import { describe, test, expect } from 'vitest'
import type { Finding, FindingsGroup, Suggestion } from '@/lib/schema/ats'
import {
  buildBatchOptimizationResult,
  markAppliedSuggestionsAsFixed,
  updateFindingPendingSuggestions,
} from '../utils'
import { isSuggestionReadyToApply } from '@/lib/ats/result/suggestion-readiness'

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

describe('批量应用建议', () => {
  test('同字段只写入最高优先级的建议，其他修改和待补充项保留', () => {
    const input: FindingsGroup = {
      high: [issue('a', suggestion('林知秋'))],
      medium: [issue('b', suggestion('林小秋'))],
      low: [issue('c', suggestion('（待补充：真实姓名）'))],
    }

    const result = buildBatchOptimizationResult(input)

    expect(result.suggestionsToApply.map((item) => item.after)).toEqual([
      '林知秋',
    ])

    expect(result).toMatchObject({
      conflictedSuggestionCount: 1,
      requiresInputSuggestionCount: 1,
      autoApplicableSuggestionCount: 1,
    })

    const updated = markAppliedSuggestionsAsFixed(
      input,
      result.appliedSuggestionIds,
    )

    expect(updated.high[0].fix.suggestions[0].fixed).toBe(true)
    expect(input.high[0].fix.suggestions[0].fixed).toBe(false)
    expect(buildBatchOptimizationResult(updated).pendingIssueCount).toBe(2)
  })

  test('相同修改只写入一次，两个相关问题同时标记完成', () => {
    const data = {
      high: [issue('a', suggestion('林知秋'))],
      medium: [],
      low: [issue('b', suggestion('林知秋'))],
    }

    const result = buildBatchOptimizationResult(data)

    expect(result.suggestionsToApply).toHaveLength(1)
    expect(result.appliedSuggestionIds).toEqual(['a:0', 'b:0'])
  })

  test('补充真实内容不覆盖已处理项', () => {
    const done = { ...suggestion('林知秋'), fixed: true }

    const data = {
      high: [],
      medium: [issue('a', done, suggestion('待补充：姓名'))],
      low: [],
    }

    const next = updateFindingPendingSuggestions(data, 'a', [
      suggestion('林小秋'),
    ])

    expect(next.medium[0].fix.suggestions).toEqual([done, suggestion('林小秋')])

    expect(
      buildBatchOptimizationResult(next).autoApplicableSuggestionCount,
    ).toBe(1)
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
