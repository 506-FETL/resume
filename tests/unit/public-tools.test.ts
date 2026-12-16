import { expect, test } from 'vitest'
import { checkResume, compareJob } from '@/guides/tools/analyze'

const base = 'name@example.com\n教育背景\n工作经历\n'

test('检查指出具体日期和占位内容，接受跨年、闰日和至今', () => {
  expect(checkResume(base + '2024-02-29 至 2025/03\n2025年4月至今')).toEqual([])

  expect(checkResume(base + '2025.07 — 2025.03 某某公司')).toEqual([
    { title: '经历日期', detail: expect.stringContaining('2025.07 — 2025.03') },
    { title: '疑似占位内容', detail: expect.stringContaining('某某公司') },
  ])

  for (const date of [
    '2025-02-29',
    '2024.13',
    '2023年2月30日',
    '2024-12-2024-01',
    '2025年3月到2024年5月',
    '2025-2024',
  ]) {
    expect(checkResume(base + date), date).toEqual([
      { title: '经历日期', detail: expect.stringContaining(date) },
    ])
  }
})

test('联系方式与章节按标题判断，日期不能代替电话号码', () => {
  expect(
    checkResume('2023-2024\n负责教育产品的工作经历模块\n[姓名]').map(
      (item) => item.title,
    ),
  ).toEqual(['联系方式', '教育背景', '经历标题', '疑似占位内容'])

  expect(
    checkResume('电话 +44 20 7946 0000\nEducation\n【项目经历】\n2023-2024'),
  ).toEqual([])

  expect(
    checkResume('138 0000 0000\n学历：本科\n实习经历\n2025.01—至今'),
  ).toEqual([])
})

test('自动提取时去重，取命中词的第一处原句', () => {
  expect(
    compareJob(
      '用 React 做组件库。React 也用于后台。',
      '熟悉 React、react，有组件库和自动化测试经验。',
      '',
    ),
  ).toEqual({
    total: 3,
    missing: ['自动化测试'],
    hits: [
      { title: 'React', detail: '用 React 做组件库', offset: 0, index: 2 },
      { title: '组件库', detail: '用 React 做组件库', offset: 0, index: 9 },
    ],
  })

  expect(compareJob('简历', '负责，熟悉，优先', '').total).toBe(0)
})

test('定位时保留原始换行和空格，按完整关键词确定第一次命中的位置', () => {
  const text = '  JavaScript。\n\t☕️ 还不会 JAVA 和 C++ ！\n使用 Java。'
  const { hits } = compareJob(text, '', 'Java, C++')

  expect(hits).toHaveLength(2)

  for (const hit of hits) {
    expect(hit.offset).toBe(text.indexOf('☕️'))

    expect(text.slice(hit.offset, hit.offset + hit.detail.length)).toBe(
      '☕️ 还不会 JAVA 和 C++',
    )

    expect(
      hit.detail.slice(hit.index, hit.index + hit.title.length).toLowerCase(),
    ).toBe(hit.title.toLowerCase())
  }
})

test('指定关键词替代自动提取并按字面匹配，区分带符号的词', () => {
  const result = compareJob(
    '我用 C++ 和 C#\nJavaScript、Node.js、用户研究',
    'Python',
    'Java,c、C++，C#;node.js；NodeXjs，C++，用户研究',
  )

  expect(result.hits.map((hit) => hit.title)).toEqual([
    'C++',
    'C#',
    'node.js',
    '用户研究',
  ])

  expect(result.missing).toEqual(['Java', 'c', 'NodeXjs'])
  expect(result.total).toBe(7)
})
