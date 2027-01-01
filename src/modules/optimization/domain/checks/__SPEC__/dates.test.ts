// @vitest-environment jsdom
import { expect, test } from 'vitest'
import { DEFAULT_BASICS } from '@/modules/resume/contracts/schema/form/identity/basic'
import { buildResumeSnapshot } from '@/modules/resume/domain/history/build-snapshot'
import { parseCheckDate } from '../dates'
import { plausiblePhone } from '../rules/contact'
import { checkResume } from '@/modules/optimization/application/content-check'

test.each([
  ['2024 年', 'year', '2024-01-01', '2024-12-31'],
  ['2024年2月', 'month', '2024-02-01', '2024-02-29'],
  ['2023/02', 'month', '2023-02-01', '2023-02-28'],
  ['2000年2月29日', 'day', '2000-02-29', '2000-02-29'],
  ['2026.4.8', 'day', '2026-04-08', '2026-04-08'],
])('按输入精度计算日期上下界 %s', (input, precision, from, to) => {
  expect(parseCheckDate(input)).toEqual({
    kind: 'date',
    precision,
    min: Date.parse(from),
    max: Date.parse(to),
  })
})

test.each([
  [' ', 'empty'],
  ['迄今', 'current'],
  ['Present', 'current'],
  ['去年秋季', 'unknown'],
  ['2023/02-01', 'unknown'],
  ['2023-001', 'unknown'],
  ['0000', 'invalid'],
  ['2026-13', 'invalid'],
  ['2026-00', 'invalid'],
  ['2026-05-00', 'invalid'],
  ['1900-02-29', 'invalid'],
  ['2026/04/31', 'invalid'],
])('日期不会把无效数值自动进位 %s', (input, kind) =>
  expect(parseCheckDate(input)).toEqual({ kind }),
)

test.each([
  ['+1 (555) 345-6789 ext.123', true],
  ['0086 10 5555 1234 转 5', true],
  ['00000000', false],
  ['(010 55551234', false],
  ['12abc34567', false],
  ['123456', false],
  ['1234567890123456', false],
])('检查含国际区号或分机的电话 %s', (input, expected) =>
  expect(plausiblePhone(input)).toBe(expected),
)

function check(basics: Record<string, unknown>, items: unknown[]) {
  const doc = buildResumeSnapshot({
    templateBinding: {
      source: 'official',
      templateId: 'default',
      templateVersion: 3,
    },
    basics: { ...DEFAULT_BASICS, name: '', ...basics },
    work_experience: { items },
  })

  return checkResume(
    doc,
    { evidence: [], resolutions: {} },
    new Date(2026, 2, 1),
  ).issues.map((i) => i.id)
}

test('空白联系方式与格式错误分别提示，姓名和邮箱齐全时无需补电话', () => {
  expect(check({}, [])).toEqual(
    expect.arrayContaining(['missing:name', 'missing:contact']),
  )

  expect(check({ name: '甲', phone: '123', email: 'a@-b.com' }, [])).toEqual(
    expect.arrayContaining(['contact:phone', 'contact:email']),
  )

  expect(check({ name: '甲', email: 'hello@example.test' }, [])).not.toContain(
    'missing:contact',
  )
})

test('工作日期分别提示缺失、无法识别、超出范围和倒序，忽略隐藏条目', () => {
  const ids = check({ birthMonth: '2030-01' }, [
    { entryId: 'one', companyName: '', workDuration: ['2022', ''] },
    { entryId: 'two', companyName: '乙', workDuration: ['2028-03', '2020-01'] },
    {
      entryId: 'three',
      companyName: '丙',
      workDuration: ['2021-02-29', '去年'],
    },
    { entryId: 'hidden', hidden: true, workDuration: ['2023-13', ''] },
  ])

  expect(ids).toEqual(
    expect.arrayContaining([
      'missing:title:work_experience:@one',
      'date:partial:work_experience:@one',
      'date:order:work_experience:@two',
      'date:future:work_experience:@two:0',
      'date:invalid:work_experience:@three:0',
      'date:unclear:work_experience:@three:1',
      'date:birth',
    ]),
  )

  expect(ids.join(' ')).not.toContain('@hidden')
})

test('只有确定重叠的工作区间才提示，端点相接可正常交接', () => {
  const work = (entryId: string, ...workDuration: string[]) => ({
    entryId,
    companyName: '单位',
    workDuration,
  })

  const ids = check({}, [
    work('a', '2020-01', '2022-12'),
    work('b', '2021-02', '2023-04'),
    work('c', '2023-04', '至今'),
  ])

  expect(ids.filter((id) => id.startsWith('date:overlap:'))).toEqual([
    'date:overlap:work_experience:@a:work_experience:@b',
  ])
})
