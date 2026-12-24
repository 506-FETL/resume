// @vitest-environment jsdom
import { expect, test } from 'vitest'
import {
  normalizeImportLines,
  validateImportMapping,
} from '../../../supabase/functions/shared/resume-import-contract'

const mapping = { basics: {}, entries: [], sections: [] }
const title = { line: 0, start: 0, end: 2 }
const job = { section: 'work_experience', start: 0, end: 1, fields: { title } }

test('映射以去空行并归一化的原文为准，不允许截断 Unicode 字符', () => {
  const lines = normalizeImportLines('  ＡＢ \r\n\r\n 📝 笔记  ')

  expect(lines).toEqual(['AB', '📝 笔记'])

  expect(validateImportMapping({ ...mapping, entries: [job] }, lines)).toBe(
    true,
  )

  for (const [start, end] of [
    [0, 1],
    [1, 2],
    [2, 5],
    [0, 6],
    [-1, 2],
    [0, 0],
    [0, 1.5],
  ]) {
    const basics = { name: { line: 1, start, end } }

    expect(validateImportMapping({ ...mapping, basics }, lines)).toBe(false)
  }
})

test('拒绝越界、缺失标题、重复归属和模型自行附加的字段', () => {
  const lines = ['青山', '前端开发', '维护业务页面']
  const range = { section: 'self_evaluation', start: 1, end: 2 }

  for (const value of [
    null,
    { ...mapping, extra: true },
    { ...mapping, basics: { salary: title } },
    { ...mapping, basics: { name: { ...title, text: '虚构' } } },
    { ...mapping, entries: [{ ...job, fields: {} }] },
    { ...mapping, entries: [{ ...job, start: 1 }] },
    { ...mapping, entries: [{ ...job, end: 3 }] },
    { ...mapping, entries: [{ ...job, section: 'basics' }] },
    { ...mapping, entries: [job], sections: [range] },
    { ...mapping, sections: [range, range] },
    { ...mapping, sections: [{ ...range, start: -1 }] },
    { ...mapping, sections: [{ ...range, end: 0 }] },
  ]) {
    expect(validateImportMapping(value, lines), JSON.stringify(value)).toBe(
      false,
    )
  }
})

test('识别输入的行数和字符数上限包含边界，不接受空行或超长字段', () => {
  expect(validateImportMapping(mapping, Array(400).fill('一'))).toBe(true)
  expect(validateImportMapping(mapping, Array(401).fill('一'))).toBe(false)
  expect(validateImportMapping(mapping, ['一'.repeat(18000)])).toBe(true)
  expect(validateImportMapping(mapping, ['一'.repeat(18001)])).toBe(false)
  expect(validateImportMapping(mapping, [])).toBe(false)
  expect(validateImportMapping(mapping, ['  '])).toBe(false)

  const basics = { name: { ...title, end: 101 } }

  expect(
    validateImportMapping({ ...mapping, basics }, ['一'.repeat(101)]),
  ).toBe(false)
})
