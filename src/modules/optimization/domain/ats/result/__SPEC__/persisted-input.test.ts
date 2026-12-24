import { expect, it } from 'vitest'
import { normalizeResumeFormData } from '@/modules/resume/contracts/schema/normalize'
import type { Suggestion } from '@/modules/optimization/contracts/ats'
import { createBasicsSection } from '../../assessment-input/personal-sections'
import {
  createNamedListSection,
  createSkillSection,
} from '../../assessment-input/collection-sections'
import { isMeaningfulAtsValue, toRawValue } from '../../assessment-input/fields'
import { countPendingAtsFindings } from '../../status'
import { buildFallbackSuggestion } from '../fallback-suggestion'
import { ensureAtsFindingsHaveSuggestions } from '../persisted-findings'
import {
  isSuggestionReadyToApply,
  isSuggestionTypeCompatibleWithBefore,
} from '../suggestion-readiness'
import {
  isNonEmptyAfter,
  isValueTypeCompatibleWithField,
} from '../normalize-suggestions'

const locate = {
  path: 'basics.name',
  sectionLabel: '基本信息',
  fieldLabel: '姓名',
  itemLabel: null,
}

const base: Suggestion = {
  kind: 'replace_value',
  valueType: 'string',
  locate,
  before: '初稿',
  after: '改稿',
  reason: '调整',
  fixed: false,
}

it('按问题计数，忽略无效定位，丢失建议时由证据生成待确认项', () => {
  const finding = {
    id: '1',
    title: '姓名',
    locate,
    why: { evidence: [{ locate, rawValue: '初稿' }] },
    fix: { suggestions: [base, { ...base, fixed: true }] },
  }

  const raw = {
    high: [finding, { ...finding, locate: { path: ' ' } }],
    medium: [
      { ...finding, id: '2', fix: { suggestions: [{ ...base, fixed: true }] } },
    ],
    low: [
      {
        ...finding,
        id: '3',
        fix: { suggestions: [{ ...base, kind: 'unknown' }] },
      },
    ],
  }

  const cleaned = ensureAtsFindingsHaveSuggestions(raw)

  expect(cleaned.high).toHaveLength(1)
  expect(cleaned.low[0].fix.suggestions[0].requiresUserInput).toBe(true)
  expect(countPendingAtsFindings(raw)).toBe(2)
  expect(countPendingAtsFindings(null)).toBe(0)
})

it('旧建议中的空列表、对象和数值数组分别校验，不能用字符串替换对象', () => {
  const ready = (patch: Partial<Suggestion>) =>
    isSuggestionReadyToApply({ ...base, ...patch })

  expect(ready({ before: [], after: ['甲'], valueType: 'string_array' })).toBe(
    true,
  )

  expect(
    ready({ before: [{}], after: [{ name: '甲' }], valueType: 'object_array' }),
  ).toBe(true)

  expect(ready({ before: [{}], after: [], valueType: 'object_array' })).toBe(
    false,
  )

  expect(
    ready({ before: [{}], after: ['甲'], valueType: 'object_array' }),
  ).toBe(false)

  expect(
    ready({
      before: { label: '开发' },
      after: { label: '维护' },
      valueType: 'skill_item',
    }),
  ).toBe(true)

  expect(ready({ before: {}, after: {}, valueType: 'object' })).toBe(false)
  expect(ready({ before: {} })).toBe(false)

  expect(
    isSuggestionTypeCompatibleWithBefore({ ...base, before: [1, 2] }),
  ).toBe(false)

  expect(isNonEmptyAfter({}, 'object')).toBe(false)

  expect(
    isValueTypeCompatibleWithField('string', {
      locate,
      rawValue: {},
      requiredWithinEntry: true,
    }),
  ).toBe(false)

  const fallback = buildFallbackSuggestion(
    { locate, rawValue: [{ name: '甲' }], requiredWithinEntry: true },
    '补充信息',
    [],
  )

  expect(fallback.valueType).toBe('object_array')
  expect(isSuggestionReadyToApply(fallback)).toBe(false)
})

it('爱好条目要求稳定编号和有效名称，缺一项均不能应用', () => {
  const hobby: Suggestion = {
    ...base,
    locate: { ...locate, path: 'hobbies.hobbies' },
    valueType: 'object_array',
    before: [],
    after: [{ entryId: 'a', name: '阅读' }],
  }

  expect(isSuggestionReadyToApply(hobby)).toBe(true)

  expect(
    isSuggestionReadyToApply({ ...hobby, after: [{ name: '阅读' }] }),
  ).toBe(false)

  expect(
    isSuggestionReadyToApply({
      ...hobby,
      after: [{ entryId: 'a', name: '<br>' }],
    }),
  ).toBe(false)
})

it('评估输入忽略只含编号的条目，保留工作年限、技能和爱好说明', () => {
  expect(isMeaningfulAtsValue([{ entryId: 'a', value: '不填' }])).toBe(false)

  expect(isMeaningfulAtsValue({ entryId: 'a', nested: [{ name: '甲' }] })).toBe(
    true,
  )

  expect(isMeaningfulAtsValue(Symbol())).toBe(false)
  expect(toRawValue(undefined)).toBeNull()

  const resume = normalizeResumeFormData({
    basics: { workYears: '2年' },
    skill_specialty: { description: '工程开发' },
  })

  expect(createBasicsSection(resume).items[0].fields).toContainEqual(
    expect.objectContaining({ rawValue: '2年' }),
  )

  expect(createSkillSection(resume)?.items[0].fields[0].rawValue).toBe(
    '工程开发',
  )

  const hobbies = createNamedListSection({
    collection: [],
    collectionKey: 'hobbies',
    description: '阅读',
    itemPrefix: '爱好',
    key: 'hobbies',
  })

  expect(hobbies?.items[0].fields[0].locate.path).toBe('hobbies.description')
})
