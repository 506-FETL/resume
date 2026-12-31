import { expect, it } from 'vitest'
import { RESUME_FORM_DEFAULTS } from '../../contracts/schema/normalize'
import { planSectionChange } from '../section-change'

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

it('按用户确认的栏目原值应用修改，已应用的提案可直接重试', () => {
  const { proposed, changed } = planSectionChange(
    'work_experience',
    change,
    expected,
  )

  expect(changed).toBe(true)
  expect(proposed.items).toEqual(change.next.items)

  expect(planSectionChange('work_experience', change, proposed).changed).toBe(
    false,
  )
})

it.each([
  ['目标经历被删除', [b]],
  ['同一字段被改写', [{ ...a, position: '后端开发' }, b]],
  ['同条经历的其他字段变化', [remoteEdit, b]],
  ['换序后新增条目', [b, c, a]],
  ['条目标识重复', [a, a]],
  ['时间范围变化', [{ ...a, workDuration: ['2024', '2025'] as string[] }, b]],
] as const)('%s，保留现有内容并要求重新确认', (_, latest) => {
  expect(() =>
    planSectionChange('work_experience', change, { items: [...latest] }),
  ).toThrow('已在别处变化')
})

it('历史确认卡缺少照片或带有过期照片时始终保留当前照片', () => {
  const basics = RESUME_FORM_DEFAULTS.basics
  const photo = { width: 40, height: 42, dataUrl: '当前照片' }
  const current = { ...basics, photo }

  const { proposed } = planSectionChange(
    'basics',
    {
      expected: basics,
      next: { ...basics, name: '新名字', photo: { dataUrl: '旧照片' } },
    },
    current,
  )

  expect(proposed).toEqual({ ...current, name: '新名字' })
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
