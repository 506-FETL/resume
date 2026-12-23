import { expect, it } from 'vitest'
import { RESUME_FORM_DEFAULTS } from '../../contracts/schema/normalize'
import { planSectionChange } from '../section-change'
import { mergeField } from '../field-merge'

const entry = (entryId: string) => ({
  ...RESUME_FORM_DEFAULTS.work_experience.items[0],
  entryId,
  companyName: entryId,
  position: '开发',
})

const a = entry('job-a'),
  b = entry('job-b'),
  c = entry('job-c')

const localEdit = { ...a, position: '前端开发' }
const remoteEdit = { ...a, companyName: '新公司' }
const expected = { items: [a, b] }
const change = { expected, next: { items: [localEdit, b] } }

it('并发换序和新增经历后按原条目标识应用修改，保留其他字段，重放不再写入', () => {
  const current = { items: [b, c, remoteEdit] }

  const { proposed, changed } = planSectionChange(
    'work_experience',
    change,
    current,
  )

  expect(changed).toBe(true)

  expect(proposed.items).toEqual([
    b,
    c,
    { ...remoteEdit, position: '前端开发' },
  ])

  expect(current.items[2].position).toBe('开发')

  expect(planSectionChange('work_experience', change, proposed)).toEqual({
    proposed,
    changed: false,
  })
})

it.each([
  ['目标经历被删除', [localEdit, b], [b]],
  ['同一字段被改写', [localEdit, b], [{ ...a, position: '后端开发' }, b]],
  ['删除目标期间其他字段变化', [b], [remoteEdit, b]],
  ['两端以不同顺序增删条目', [b, a], [a, b, c]],
] as const)('%s，不能覆盖已保存的修改', (_, next, latest) => {
  expect(() =>
    planSectionChange(
      'work_experience',
      { expected, next: { items: [...next] } },
      { items: [...latest] },
    ),
  ).toThrow('已在别处变化')
})

it('缺少完整原值或栏目结构不符时拒绝，不把异常输入当空栏目', () => {
  for (const invalid of [undefined, '旧值', []]) {
    expect(() =>
      planSectionChange(
        'work_experience',
        { ...change, expected: invalid },
        expected,
      ),
    ).toThrow('完整内容')
  }

  expect(() =>
    planSectionChange(
      'work_experience',
      { ...change, next: { items: [{ entryId: 'bad', companyName: 12 }] } },
      expected,
    ),
  ).toThrow('格式不一致')
})

it('没有唯一条目标识的并发列表或非条目列表不能按下标合并', () => {
  const conflict = (): never => {
    throw new Error('冲突')
  }

  for (const current of [
    [a, a],
    [{ ...b, entryId: '' }, a],
    [null, b],
  ]) {
    expect(() =>
      mergeField(
        'items',
        [a, b],
        [localEdit, b],
        current,
        conflict,
        'work_experience',
      ),
    ).toThrow('冲突')
  }

  expect(() =>
    mergeField(
      'workDuration',
      ['2023', '2024'],
      ['2022', '2024'],
      ['2023', '2025'],
      conflict,
      'entry',
    ),
  ).toThrow('冲突')
})

it.each(['photo', 'templateBinding'])(
  '%s 的标识与参数必须来自同一次选择',
  (key) => {
    const conflict = (): never => {
      throw new Error('冲突')
    }

    expect(() =>
      mergeField(
        key,
        { source: 'old', version: 1 },
        { source: 'next', version: 1 },
        { source: 'old', version: 2 },
        conflict,
      ),
    ).toThrow('冲突')
  },
)
