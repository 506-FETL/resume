// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { createBlankResume, parseResumeText } from '../../parse/parse-text'
import {
  mergeImportMapping,
  hasResumeContent,
} from '@/modules/import/application/mapping-service'
import { resumeHtmlToText } from '@/lib/html/resume-text'

it('旧记录没有行号时按学校和日期归并，不支持的学历名称保留在说明中', () => {
  const text = '示例大学 结业班 2020-2023'
  const content = createBlankResume()

  expect(hasResumeContent(content)).toBe(false)

  content.edu_background.items.push({
    entryId: 'edu',
    hidden: false,
    schoolName: '示例大学',
    degree: '不填',
    duration: ['2020', '2023'],
    professional: '',
    eduInfo: '',
  })

  const result = mergeImportMapping(
    text,
    { content, unassignedText: text, warnings: [] },
    {
      basics: {},
      sections: [],
      entries: [
        {
          section: 'edu_background',
          start: 0,
          end: 0,
          fields: {
            title: { line: 0, start: 0, end: 4 },
            degree: { line: 0, start: 5, end: 8 },
            startDate: { line: 0, start: 9, end: 13 },
            endDate: { line: 0, start: 14, end: 18 },
          },
        },
      ],
    },
  )

  expect(result.content.edu_background.items).toMatchObject([
    {
      entryId: 'edu',
      schoolName: '示例大学',
      degree: '不填',
      duration: ['2020', '2023'],
    },
  ])

  expect(result.content.edu_background.items[0].eduInfo).toContain('结业班')
  expect(content.edu_background.items[0].eduInfo).toBe('')
  expect(hasResumeContent(result.content)).toBe(true)
  content.edu_background.items[0].schoolName = ''
  expect(hasResumeContent(content)).toBe(true)
})

it('跨越原有标题的映射不重复认领另一段正文，独立新经历按来源行分配', () => {
  const text = [
    '工作经历',
    '甲公司 | 开发 2020-2021',
    '负责平台',
    '乙公司 | 测试 2022-2023',
    '维护系统',
    '项目实战',
    '项目说明',
  ].join('\n')

  const local = parseResumeText(text)

  expect(local.content.work_experience.items).toHaveLength(2)

  const result = mergeImportMapping(text, local, {
    basics: {},
    sections: [],
    entries: [
      {
        section: 'work_experience',
        start: 1,
        end: 4,
        fields: {
          title: { line: 1, start: 0, end: 3 },
          subtitle: { line: 1, start: 6, end: 8 },
          startDate: { line: 1, start: 9, end: 13 },
          endDate: { line: 1, start: 14, end: 18 },
        },
      },
      {
        section: 'project_experience',
        start: 5,
        end: 6,
        fields: { title: { line: 5, start: 0, end: 4 } },
      },
    ],
  })

  const [first, second] = result.content.work_experience.items

  expect(resumeHtmlToText(first.workInfo)).toBe('负责平台')
  expect(resumeHtmlToText(second.workInfo)).toBe('维护系统')

  expect(result.content.project_experience.items[0].projectInfo).toContain(
    '项目说明',
  )
})

it('同名公司有明确的不同标题行时不合并经历', () => {
  const text = '工作经历\n甲公司 | 开发 2020-2021\n负责平台\n甲公司\n维护系统'
  const local = parseResumeText(text)

  const mapped = mergeImportMapping(text, local, {
    basics: {},
    sections: [],
    entries: [
      {
        start: 3,
        end: 4,
        section: 'work_experience',
        fields: { title: { line: 3, start: 0, end: 3 } },
      },
    ],
  })

  expect(mapped.content.work_experience.items).toHaveLength(2)
  expect(mapped.content.work_experience.items[1].workInfo).toContain('维护系统')
})

it('续页说明并入原模块，无法定位的经历保留为待分配文本', () => {
  const parsed = parseResumeText(
    '求职意向\n技术支持\n个人技能：开发\n技能（续页）：测试\n工作经历\n备注：甲公司\n甲公司\n校验流程\n教育经历\n信息 | 示例大学 2018-2022',
  )

  expect(parsed.content.job_intent.jobIntent).toBe('技术支持')
  expect(parsed.content.skill_specialty.description).toContain('测试')
  expect(parsed.unassignedText).toContain('甲公司')
  expect(parsed.unassignedText).toContain('信息 | 示例大学')
})
