// @vitest-environment jsdom
import { expect, test } from 'vitest'
import { parseResumeText } from '../parse'
import { resumeHtmlToText } from '@/lib/html/resume-text'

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
