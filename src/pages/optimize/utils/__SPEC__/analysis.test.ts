import { test, expect, vi } from 'vitest'
import { analysisSteps } from '../analysis'
import {
  detectValueType,
  renderPreview,
  renderValue,
  isEmptyValue,
  calculateReadabilityRating,
  getFieldLabel,
  callAll,
} from '../values'

test('本机与云端检测使用不同起点，失败停在实际步骤', () => {
  const local = analysisSteps({ offline: true, status: 'uploading' })

  expect(local[0]).toEqual({ label: '上传本地简历', state: 'active' })
  expect(local.slice(1).every((step) => step.state === 'pending')).toBe(true)

  expect(
    analysisSteps({ status: 'thinking' }).map((step) => step.state),
  ).toEqual(['complete', 'active', 'pending', 'pending'])

  expect(
    analysisSteps({ status: 'idle', failedStep: 'saving' }).map(
      (step) => step.state,
    ),
  ).toEqual(['complete', 'complete', 'complete', 'failed'])

  expect(
    analysisSteps({ status: 'complete' }).every(
      (step) => step.state === 'complete',
    ),
  ).toBe(true)
})

test.each([
  { value: null, type: 'empty' },
  { value: [null, ''], type: 'empty' },
  { value: '   ', type: 'empty' },
  { value: [], type: 'empty' },
  { value: ['2026', null], type: 'date_range' },
  { value: ['甲', '乙', '丙'], type: 'string_array' },
  { value: [{ label: 'JS', proficiencyLevel: 2 }], type: 'skill_list' },
  { value: { label: 'JS', proficiencyLevel: 2 }, type: 'skill_item' },
  { value: [{ name: '英语' }], type: 'certificate_list' },
  { value: [{ name: '英语', year: 2026 }], type: 'object_array' },
  { value: { name: '林' }, type: 'object' },
  { value: '正文', type: 'string' },
])('预览按内容区分 $type %#', ({ value, type }) =>
  expect(detectValueType(value)).toBe(type),
)

test('预览保留日期开区间、技能等级与证书名，长富文本截断后带省略号', () => {
  expect(renderPreview('   ', 'string')).toBe('（空）')
  expect(renderPreview(['2023', null], 'date_range')).toBe('2023 至 至今')
  expect(renderPreview(['', '2025'], 'date_range')).toBe('未填 至 2025')

  expect(
    renderPreview([{ label: 'JS', proficiencyLevel: 2 }], 'skill_list'),
  ).toBe('JS(2)')

  expect(renderPreview([{ name: '英语' }], 'certificate_list')).toBe('英语')
  expect(renderPreview(['A', 'B', 'C'], 'string_array')).toBe('A、B、C')
  expect(renderPreview('<b>研发</b>', 'html_string')).toBe('研发')

  expect(renderPreview('<p>' + '简'.repeat(151) + '</p>', 'html_string')).toBe(
    '简'.repeat(150) + '...',
  )

  expect(renderPreview({ value: '文'.repeat(120) }, 'object')).toHaveLength(103)
  expect(renderPreview([{ id: 'one' }], 'object_array')).toBe('[{"id":"one"}]')
  expect(renderPreview(0, 'number')).toBe('0')
})

test('零和否不是空值，普通字段保留标签与列表内容', () => {
  expect([0, false, null, '', undefined].map(isEmptyValue)).toEqual([
    false,
    false,
    true,
    true,
    true,
  ])

  expect(
    [false, true, 0, '', null, [], ['甲', '乙'], { a: 1 }].map(renderValue),
  ).toEqual(['否', '是', '0', '-', '-', '-', '甲, 乙', '{"a":1}'])

  expect(getFieldLabel('name')).toBe('姓名')
  expect(getFieldLabel('topic')).toBe('topic')

  expect([2, 3, 5, 7, 9].map(calculateReadabilityRating)).toEqual([
    'text-red-600',
    'text-orange-600',
    'text-yellow-600',
    'text-emerald-600',
    'text-green-600',
  ])

  const receive = vi.fn()
  const notify = vi.fn()

  callAll([receive, notify])('revision')
  expect(receive).toHaveBeenCalledBefore(notify)
  expect(notify).toHaveBeenCalledWith('revision')
})
