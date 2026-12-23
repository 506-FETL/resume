// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { normalizeResumeFormData } from '@/modules/resume/contracts/schema/normalize'
import { getResumeSections } from '../analysis-rules/resume'

it('归并基本信息、经历和列表时保留字段含义，排除隐藏项并规范日期', () => {
  const resume = normalizeResumeFormData({
    basics: { customFields: [{ label: '作品集', value: ' sample.example ' }] },
    job_intent: { jobIntent: '前端研发', expectedSalary: 13000 },
    application_info: {
      applicationSchool: '甲大学',
      applicationMajor: '计算机',
    },
    edu_background: {
      items: [
        {
          schoolName: '乙大学',
          professional: '软件工程',
          duration: ['2021-09', '2025-06'],
        },
      ],
    },
    campus_experience: {
      items: [
        { experienceName: '编程社', role: '讲师', campusInfo: '<p>排课</p>' },
      ],
    },
    project_experience: {
      items: [
        {
          projectName: '地图',
          participantRole: '开发',
          projectInfo: '<p>瓦片渲染</p>',
        },
      ],
    },
    skill_specialty: { skills: [{ label: 'React', proficiencyLevel: '熟练' }] },
    honors_certificates: {
      certificates: [{ name: 'CET-6' }, { name: '隐藏证书', hidden: true }],
    },
    hobbies: {
      hobbies: [{ name: '摄影' }, { name: '隐藏爱好', hidden: true }],
    },
  })

  const text = getResumeSections(resume)
    .flatMap((s) => s.lines)
    .join('\n')

  for (const value of [
    '作品集：sample.example',
    '期望薪资：13000',
    '报考学校：甲大学',
    '乙大学',
    '2021.09',
    '2025.06',
    '编程社',
    '排课',
    '地图',
    '瓦片渲染',
    'React (熟练)',
    '- CET-6',
    '- 摄影',
  ]) {
    expect(text).toContain(value)
  }

  expect(text).not.toMatch(/隐藏|<p>/)
})
