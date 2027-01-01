import { expect, test } from 'vitest'
import {
  hasUnresolvedSuggestionInput,
  isSuggestionReadyToApply,
} from '@/modules/optimization/domain/ats/result'
import { buildFallbackSuggestion } from '../fallback-suggestion'
import { normalizeSuggestion } from '../normalize-suggestions'
import type { AtsAssessmentField } from '@/modules/optimization/domain/ats/types'
import type { RawValue } from '@/modules/optimization/contracts/ats'

function field(path: string, rawValue: RawValue): AtsAssessmentField {
  return {
    locate: {
      path,
      fieldLabel: '测试字段',
      sectionLabel: '经历',
      itemLabel: null,
    },
    rawValue,
    requiredWithinEntry: true,
  }
}

function normalize(
  target: AtsAssessmentField,
  changes: Record<string, unknown>,
) {
  const { locate, rawValue } = target

  return normalizeSuggestion(
    {
      locate,
      before: rawValue,
      kind: 'replace_value',
      fixed: true,
      ...changes,
    },
    new Map([[locate.path, target]]),
  )
}

test('新建议不能自行推断空原值的类型', () => {
  expect(
    normalize(field('basics.value', null), { valueType: 'number', after: 1 }),
  ).toBeNull()
})

test.each([
  { valueType: 'number', before: 2, after: 0, invalid: NaN },
  { valueType: 'boolean', before: true, after: false, invalid: 'false' },
])(
  '接受有效的 $valueType 假值，不采信模型返回的已修复标记',
  ({ valueType, before, after, invalid }) => {
    const target = field('basics.value', before)
    const suggestion = normalize(target, { valueType, after })

    expect(suggestion).toMatchObject({ fixed: false, before, after })
    expect(isSuggestionReadyToApply(suggestion!)).toBe(true)
    expect(normalize(target, { valueType, after: invalid })).toBeNull()

    const pending = buildFallbackSuggestion(target, '补充数据')

    expect(pending.after).toBe(before)
    expect(hasUnresolvedSuggestionInput([suggestion!, pending])).toBe(true)
  },
)

test('修正日期需要起止两个值，旧报告中的残缺区间也不能直接应用', () => {
  const target = field('work_experience.items.0.workDuration', [
    '2020.1',
    '至今',
  ])

  const kind = 'normalize_date'
  const valueType = 'string_array'

  const suggestion = normalize(target, {
    kind,
    valueType,
    after: ['2020-01', '至今'],
  })

  expect(suggestion).not.toBeNull()
  expect(hasUnresolvedSuggestionInput([suggestion!])).toBe(false)

  for (const after of [
    [],
    ['2020-01'],
    ['2020-01', ' '],
    ['2020', '2021', '2022'],
  ]) {
    expect(normalize(target, { kind, valueType, after })).toBeNull()

    expect(
      isSuggestionReadyToApply({
        ...suggestion!,
        valueType: 'date_range',
        after,
      }),
    ).toBe(false)
  }

  const fallback = buildFallbackSuggestion(target, '补齐日期')

  expect(fallback.kind).toBe('normalize_date')

  expect(fallback.after).toEqual(target.rawValue)
  expect(isSuggestionReadyToApply(fallback)).toBe(false)

  expect(
    isSuggestionReadyToApply({
      ...fallback,
      after: ['2020-01', '至今'],
      requiresUserInput: false,
    }),
  ).toBe(true)
})

const skill = {
  entryId: 's',
  label: '设计',
  proficiencyLevel: '熟练',
  displayType: 'text',
}

const certificate = { entryId: 'c', name: '教师资格证' }
const hobby = { entryId: 'h', name: '游泳' }

test('新建议不能自行推断空原值的类型', () => {
  expect(
    normalize(field('basics.value', null), { valueType: 'number', after: 1 }),
  ).toBeNull()
})

test.each([
  {
    path: 'skill_specialty.skills',
    type: 'skill_list',
    item: skill,
    invalid: [
      { ...skill, proficiencyLevel: '极好' },
      { ...skill, displayType: '其他' },
      { ...skill, entryId: '' },
    ],
  },
  {
    path: 'honors_certificates.certificates',
    type: 'certificate_list',
    item: certificate,
    invalid: [{ name: '资格证' }, { ...certificate, name: '&nbsp;' }],
  },
  {
    path: 'hobbies.hobbies',
    type: 'object_array',
    item: hobby,
    invalid: [{ entryId: 'h' }, { ...hobby, name: '（待补充：兴趣）' }],
  },
])(
  '$path 空列表只能填入有身份且内容完整的条目',
  ({ path, type, item, invalid }) => {
    const target = field(path, [])

    const suggestion = normalize(target, {
      valueType: 'object_array',
      after: [item],
    })

    expect(suggestion).toMatchObject({ valueType: type, after: [item] })
    expect(isSuggestionReadyToApply(suggestion!)).toBe(true)

    expect(
      normalize(target, { valueType: 'string_array', after: ['文本'] }),
    ).toBeNull()

    for (const entry of invalid) {
      expect(
        isSuggestionReadyToApply({ ...suggestion!, after: [item, entry] }),
      ).toBe(false)
    }

    const fallback = buildFallbackSuggestion(target, '补齐信息')

    expect(fallback).toMatchObject({
      valueType: type,
      requiresUserInput: true,
      after: [],
    })

    expect(
      isSuggestionReadyToApply({ ...fallback, requiresUserInput: false }),
    ).toBe(false)
  },
)

test('核对原始条目时忽略键顺序，拒绝身份已变的建议', () => {
  const target = field('hobbies.hobbies', [hobby])

  const update = {
    valueType: 'object_array',
    after: [{ ...hobby, name: '长跑' }],
  }

  expect(
    normalize(target, { ...update, before: [{ name: '游泳', entryId: 'h' }] }),
  ).toMatchObject({ before: [hobby] })

  expect(
    normalize(target, {
      ...update,
      before: [{ ...hobby, entryId: 'another' }],
    }),
  ).toBeNull()
})
