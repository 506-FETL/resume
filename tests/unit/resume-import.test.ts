// @vitest-environment jsdom
import { expect, test, vi } from 'vitest'
import { parseResumeText } from '@/lib/resume-import/parse'
import { resumeHtmlToText } from '@/lib/resume-import/text'
import {
  normalizeImportLines,
  validateImportMapping,
} from '../../supabase/functions/shared/resume-import-contract'

test('从联系方式识别姓名和求职目标，重复的附加信息只保留一次', () => {
  const { content, unassignedText } = parseResumeText(
    [
      '林晓',
      '前端工程师',
      '邮箱: lin@example.org | 电话: 13800000000',
      '女 | 23岁 | 本科在读',
      '23岁',
      'https://portfolio.example.org',
      '意向城市：杭州',
      '其他说明待核对',
    ].join('\r\n'),
  )

  expect(content.basics).toMatchObject({
    name: '林晓',
    email: 'lin@example.org',
    phone: '13800000000',
    gender: '女',
    customFields: [
      { label: '年龄', value: '23岁' },
      { label: '在读情况', value: '本科在读' },
      { label: '个人主页', value: 'https://portfolio.example.org' },
    ],
  })

  expect(content.job_intent).toMatchObject({
    jobIntent: '前端工程师',
    intentionalCity: '杭州',
  })

  expect(unassignedText).toBe('其他说明待核对')
})

test('独立日期只归属相邻的一份工作，续页职责和技术栈不拆成新工作', () => {
  const { content, unassignedText } = parseResumeText(
    [
      '【工作经历】',
      '以下顺序待核对',
      '2019年9月—2021年10月',
      '青山公司 前端工程师',
      '负责面向客户的产品',
      '工作经历（续）',
      '技术栈：React | TypeScript',
      '2021.11 至今',
      '海风研究院 | 工程师',
      '维护工具链',
    ].join('\n'),
  )

  expect(content.work_experience.items).toMatchObject([
    {
      companyName: '青山公司',
      position: '前端工程师',
      workDuration: ['2019-09', '2021-10'],
      workInfo: '<p>负责面向客户的产品<br>技术栈：React | TypeScript</p>',
    },
    {
      companyName: '海风研究院',
      position: '工程师',
      workDuration: ['2021-11', '至今'],
      workInfo: '<p>维护工具链</p>',
    },
  ])

  expect(unassignedText).toBe('以下顺序待核对')
})

test('教育、实习、项目与校园经历各自保留职位和时间，原文中的标签只作为文字', () => {
  const { content } = parseResumeText(
    [
      'Name: Alex Chen',
      '求职意向：研究助理',
      'Education',
      '青山大学 | 计算机 | 硕士',
      '2019/1 - 2021/12',
      '实习经历',
      '星河 | 实习生 | 2021-01 - 2021-06',
      '参与原型开发',
      'Projects',
      '排版工具 | 负责人 | 2022 - Present',
      '开发 <main> & "A" 模块',
      '校园经历',
      '社团名称：摄影社 | 社长',
      '专业技能：TypeScript',
      '证书：普通话',
      '自我评价：喜欢开源',
      '爱好：摄影',
    ].join('\n'),
  )

  expect(content.basics.name).toBe('Alex Chen')
  expect(content.job_intent.jobIntent).toBe('研究助理')

  expect(content.edu_background.items).toMatchObject([
    {
      schoolName: '青山大学',
      professional: '计算机',
      degree: '硕士',
      duration: ['2019-01', '2021-12'],
    },
  ])

  expect(content.internship_experience.items).toMatchObject([
    {
      companyName: '星河',
      position: '实习生',
      internshipDuration: ['2021-01', '2021-06'],
    },
  ])

  expect(content.project_experience.items).toMatchObject([
    {
      projectName: '排版工具',
      participantRole: '负责人',
      projectDuration: ['2022', '至今'],
    },
  ])

  const html = content.project_experience.items[0].projectInfo

  expect(html).not.toContain('<main>')
  expect(resumeHtmlToText(html)).toBe('开发 <main> & "A" 模块')

  expect(content.campus_experience.items).toMatchObject([
    { experienceName: '摄影社', role: '社长' },
  ])

  expect(content.skill_specialty.description).toBe('<p>TypeScript</p>')
  expect(content.honors_certificates.description).toBe('<p>普通话</p>')
  expect(content.self_evaluation.content).toBe('<p>喜欢开源</p>')
  expect(content.hobbies.description).toBe('<p>摄影</p>')
})

test('缺少可靠标题或日期无效时原文留给用户核对，不凭职责推断雇主', () => {
  const text = '2022.13 - 2023.02\n职责：维护项目 | 支持运营\n负责开发'
  const parsed = parseResumeText('工作经历\n' + text)

  expect(parsed.content.work_experience.items).toEqual([])
  expect(parsed.unassignedText).toBe(text)
  expect(parsed.warnings).toHaveLength(1)
  expect(() => parseResumeText('字'.repeat(60_001))).toThrow('60000')
})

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

test('普通字段直接提取文字，HTML、实体和换行仍按浏览器语义处理', () => {
  const parse = vi.spyOn(DOMParser.prototype, 'parseFromString')

  expect(resumeHtmlToText('  开发👩‍💻\n\n\n交付  ')).toBe('开发👩‍💻\n\n交付')
  expect(parse).not.toHaveBeenCalled()
  expect(resumeHtmlToText('研发 &amp; 测试')).toBe('研发 & 测试')
  expect(resumeHtmlToText('甲\r\n乙\r丙\0丁')).toBe('甲\n乙\n丙丁')

  expect(resumeHtmlToText('<p>项目<br>一</p><script>忽略</script>')).toBe(
    '项目\n一',
  )
})
