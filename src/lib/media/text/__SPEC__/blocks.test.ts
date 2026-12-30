import { expect, it } from 'vitest'
import { splitSourceText } from '../../../../../supabase/functions/shared/text-blocks'

it('分块保留页码和原文位置，不能切开代理对或产生空白块', () => {
  const text = '甲\u{1F600}乙  '

  const parts = splitSourceText(text, 2, [
    { start: 0, end: text.length, page: 3 },
  ])

  expect(parts.map((item) => item.text)).toEqual(['甲', '\u{1F600}', '乙 '])

  for (const item of parts) {
    expect(item.page).toBe(3)
    expect(text.slice(item.start, item.end)).toBe(item.text)
  }

  expect(() => splitSourceText(text, 1, [])).toThrow(RangeError)
})
