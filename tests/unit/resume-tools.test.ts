// @vitest-environment jsdom
import { expect, test } from 'vitest'
import { normalizeResumeFormData } from '@/lib/schema'
import { normalizeJobDescriptionComparisonResult } from '@/pages/optimize/components/advanced-tools/job-description/utils'
import { buildAtsPreview } from '@/pages/optimize/components/advanced-tools/ats-preview/utils'
import { getResumeSections } from '@/pages/optimize/components/advanced-tools/shared/resume'
import { findEvidence } from '@/pages/optimize/components/advanced-tools/shared/matches'
import {
  comparisonSections,
  jobTerms,
  resumeStamp,
} from '@/pages/optimize/components/advanced-tools/job-description/keywords'
import {
  suggestGuide,
  writingSamples,
} from '@/pages/optimize/components/advanced-tools/benchmark/utils'

const resume = normalizeResumeFormData({
  basics: { name: '林意', email: 'Lin@example.test' },
  work_experience: {
    items: [
      {
        companyName: '甲',
        workInfo:
          '<p>用 JavaScript 开发场景编辑器。</p><p>完成 React &amp; C++ 对接。<br>部署到云端。</p>',
      },
      { companyName: '乙', workInfo: '<p>Java 后端开发</p>', hidden: true },
    ],
  },
  skill_specialty: { skills: [{ label: 'Go', hidden: true }] },
})

test('纯文本还原段落，保留邮件大小写，排除隐藏的经历和技能', () => {
  const { plainText, checks } = buildAtsPreview(resume)

  expect(plainText).toContain('完成 React & C++ 对接。\n   - 部署到云端。')
  expect(plainText).toContain('Lin@example.test')
  expect(plainText).not.toMatch(/后端|<p>|Go|不填|乙/)

  expect(
    checks.filter((check) => !check.passed).map((check) => check.label),
  ).toEqual(['求职意向'])

  expect(checks.flatMap((check) => check.hint ?? [])).toEqual([
    '未填写意向岗位',
  ])

  expect(writingSamples(resume)).toHaveLength(1)

  expect(writingSamples(resume)[0].text).toBe(
    '用 JavaScript 开发场景编辑器。\n完成 React & C++ 对接。\n部署到云端。',
  )

  expect(buildAtsPreview(normalizeResumeFormData({})).plainText).toBe('')
})

test('按原文核对词边界，忽略大小写，支持带符号的技能', () => {
  const sections = getResumeSections(resume)

  expect(jobTerms('熟悉 React、react 和 C++，有性能优化经验')).toEqual([
    'React',
    'C++',
    '性能优化',
  ])

  expect(findEvidence(sections, 'Java')).toHaveLength(0)
  expect(findEvidence(sections, 'C')).toHaveLength(0)
  expect(findEvidence(sections, 'C++')).toHaveLength(1)

  expect(findEvidence(sections, 'REACT')[0]).toMatchObject({
    label: '工作经历',
    text: '完成 React & C++ 对接。',
  })
})

test('意向优先于经历，内容变化使上次比对过期', () => {
  const next = {
    ...resume,
    job_intent: { ...resume.job_intent, jobIntent: '财务经理' },
  }

  expect(suggestGuide(resume).key).toBe('frontend')
  expect(suggestGuide(next).key).toBe('finance')
  expect(resumeStamp(next)).not.toEqual(resumeStamp(resume))

  expect(resumeStamp(normalizeResumeFormData(resume))).toEqual(
    resumeStamp(resume),
  )
})

test('拒绝空的模型回复，只展示可核对的关键词与栏目', () => {
  const normalize = normalizeJobDescriptionComparisonResult

  expect(() => normalize({})).toThrow(/未收到完整/)
  expect(() => normalize({ summary: '情况良好' })).toThrow(/没有收到可核对/)

  const result = normalize({
    summary: '检查技术关键词',
    extractedKeywords: ['React', 'react', '', 12, 'Vue'],
    sectionMatches: [
      { sectionKey: 'other', analysis: '不存在', matchedKeywords: ['Vue'] },
    ],
  })

  expect(result.extractedKeywords).toEqual(['React', 'Vue'])
  expect(result.sectionMatches).toEqual([])
})

test('未写公司名的经历不沿用上一家公司的名称', () => {
  const samples = writingSamples(
    normalizeResumeFormData({
      work_experience: {
        items: [
          { companyName: '甲公司', workInfo: '第一份经历' },
          { position: '产品运营', workInfo: '第二份经历' },
        ],
      },
    }),
  )

  expect(samples[1]).toMatchObject({
    label: '工作经历 · 产品运营',
    text: '第二份经历',
  })
})

test('职位比对仅发正文，排除基本信息和隐藏条目', () => {
  const sections = comparisonSections(resume)

  expect(sections.work_experience.join(' ')).toContain('JavaScript')
  expect(sections).not.toHaveProperty('basics')
  expect(JSON.stringify(sections)).not.toMatch(/后端|Lin@example|林意|<p>/)
})

test('同名实习保留各自的岗位和原文，全栈意向优先于单项技能', () => {
  const source = normalizeResumeFormData({
    job_intent: { jobIntent: '全栈开发工程师' },
    internship_experience: {
      items: [
        {
          companyName: '同一公司',
          position: '开发',
          internshipInfo: '<p>React 项目</p><p>交付 Vue 组件库</p>',
        },
        {
          companyName: '同一公司',
          position: '测试',
          internshipInfo: '自动化用例',
        },
      ],
    },
  })

  const choices = writingSamples(source)

  expect(suggestGuide(source).key).toBe('fullstack')
  expect(choices).toHaveLength(2)
  expect(choices[0].key).not.toBe(choices[1].key)
  expect(choices[0].text).toBe('React 项目\n交付 Vue 组件库')
  expect(choices[1].detail).toBe('测试')
})
