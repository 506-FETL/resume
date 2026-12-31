import { expect, test } from 'vitest'
import { normalizeImportLines } from '../../../supabase/functions/shared/resume-import-contract'
import { convertModelMapping } from '../../../supabase/functions/resume-import/core'

const title = { line: 0, text: '青山' }
const job = { section: 'work_experience', start: 0, end: 1, fields: { title } }

test('只保留原文中能定位的字段，忽略空白、未知字段和截断的 Unicode 字符', () => {
  const lines = normalizeImportLines('  ＡＢ \r\n\r\n 📝 笔记  ')

  expect(lines).toEqual(['AB', '📝 笔记'])

  expect(
    convertModelMapping(
      {
        basics: {
          name: { line: 0, text: ' AB ', extra: true },
          city: { line: 1, text: '📝' },
          phone: { line: 1, text: '\ud83d' },
          jobTitle: { line: 1, text: '\udcdd' },
          email: { line: 0, text: '虚构' },
          salary: { line: 0, text: 'AB' },
        },
        extra: '不缓存原文',
      },
      lines,
    ),
  ).toEqual({
    basics: {
      name: { line: 0, start: 0, end: 2 },
      city: { line: 1, start: 0, end: 2 },
    },
    entries: [],
    sections: [],
  })
})

test('跳过无效和重叠范围，不影响相邻条目或同一条目的其他字段', () => {
  const lines = ['青山', '2024 至 2024', '维护业务页面']
  const range = { section: 'self_evaluation', start: 2, end: 2 }
  const date = { line: 1, text: '2024' }

  expect(
    convertModelMapping(
      {
        entries: [
          null,
          { ...job, fields: {} },
          { ...job, end: 3 },
          { ...job, start: 1 },
          { ...job, section: 'basics' },
          {
            ...job,
            fields: {
              title,
              subtitle: { line: 2, text: lines[2] },
              startDate: date,
              endDate: date,
            },
          },
          job,
        ],
        sections: [
          { ...range, start: -1 },
          { ...range, end: 0 },
          { ...range, start: 1 },
          range,
          range,
        ],
      },
      lines,
    ),
  ).toEqual({
    basics: {},
    entries: [
      {
        ...job,
        fields: {
          title: { line: 0, start: 0, end: 2 },
          startDate: { line: 1, start: 0, end: 4 },
          endDate: { line: 1, start: 7, end: 11 },
        },
      },
    ],
    sections: [range],
  })
})

test('没有真实有效的字段或范围时拒绝整份结果', () => {
  const lines = ['青山', '一'.repeat(101)]

  for (const value of [
    null,
    {},
    { basics: { name: { line: 1, text: lines[1] } } },
    { basics: { name: { line: 1.5, text: '一' } } },
    { basics: { name: { line: 0, text: ' ' } } },
    { entries: [{ ...job, fields: { title: { line: 0, text: '虚构' } } }] },
    { sections: [{ section: 'hobbies', start: 0, end: 2 }] },
  ])
    expect(convertModelMapping(value, lines)).toBeNull()
})

test('结束年份和正文数字重复时，日期只对应原文日期段', () => {
  const fields = {
    title,
    startDate: { line: 1, text: '2019' },
    endDate: { line: 1, text: '2020' },
  }

  const result = convertModelMapping({ entries: [{ ...job, fields }] }, [
    '青山',
    '2019 至 2020 培训 2020 人',
  ])

  expect(result?.entries[0].fields.endDate).toEqual({
    line: 1,
    start: 7,
    end: 11,
  })
})
