import { expect, it } from 'vitest'
import {
  normalizeMultilineText,
  normalizeInlineText,
  normalizeDateToken,
  normalizeDateRange,
  isStructurallyEmpty,
} from '../analysis-rules/text'

it('正文修剪行内空格并将连续空段合并，保留段落边界', () => {
  expect(normalizeInlineText('  React\t JS  ')).toBe('React JS')

  expect(
    normalizeMultilineText('\n\n  研发 \r\n\r\n \n  前端   项目\r 后端\r\r'),
  ).toBe('研发\n\n前端 项目\n后端')

  expect(normalizeMultilineText(null)).toBe('')
})

it('日期沿用原有精度，统一至今标记并保留无法识别的日期', () => {
  expect(normalizeDateRange(['2024年3月', ' PRESENT ', '2025'])).toEqual([
    '2024.03',
    '至今',
  ])

  expect(normalizeDateRange(['2024/2/29'])).toEqual(['2024.02.29', ''])
  expect(normalizeDateRange(undefined)).toEqual(['', ''])
  expect(normalizeDateToken(' 待核对 ')).toBe('待核对')
})

it('只将没有有效内容的嵌套字段判为空，布尔选项和有效数字需要保留', () => {
  expect(
    isStructurallyEmpty([
      { description: ' \t ', count: 0, other: [null, undefined, []] },
    ]),
  ).toBe(true)

  expect(isStructurallyEmpty({ hidden: false })).toBe(false)
  expect(isStructurallyEmpty({ count: 1 })).toBe(false)
  expect(isStructurallyEmpty([' ', { data: ['React'] }])).toBe(false)
})
