// @vitest-environment jsdom
import { test, expect } from 'vitest'
import type { Suggestion } from '@/pages/optimize/types'
import { normalizeResumeFormData } from '@/modules/resume/contracts/schema/normalize'
import {
  experienceFields,
  matchExperiences,
  prioritizeLine,
} from '../../benchmark/experience'
import { changedSentences, editablePassages, passageFields } from '../sentences'

function replace(before: string, after: string): Suggestion {
  return {
    before,
    after,
    kind: 'replace_text',
    valueType: 'html_string',
    fixed: false,
    reason: '说明结果',
    locate: {
      path: 'work_experience.items.0.workInfo',
      sectionLabel: '工作经历',
      itemLabel: '工作 1',
      fieldLabel: '工作描述',
    },
  }
}

test('相关经历排在前面，忽略已隐藏的经历，保留原下标并区分 Java 和 JavaScript', () => {
  const resume = normalizeResumeFormData({})
  const item = resume.work_experience.items[0]

  resume.work_experience.items = [
    {
      ...item,
      entryId: 'hidden',
      hidden: true,
      workInfo: '<p>Java Spring</p>',
    },
    { ...item, entryId: 'first', workInfo: '<p>JavaScript</p>' },
    { ...item, entryId: 'second', workInfo: '<p>Java</p>' },
  ]

  const { ranked } = matchExperiences(experienceFields(resume), 'Java')

  expect(ranked.map((r) => r.sample.entryId)).toEqual(['second', 'first'])
  expect(ranked[0].sample.path).toBe('work_experience.items.2.workInfo')
  expect(ranked[1].hits).toHaveLength(0)
})

test('保留链接，首段已有相同表述时不再提示换序，复杂结构留给编辑器', () => {
  const link = '<p>开发 <a href="/demo">React</a> 组件。</p>'
  const first = '<p>服务端开发。</p>'

  expect(prioritizeLine(first + link, ['React'])?.html).toBe(link + first)
  expect(prioritizeLine(link + link, ['React'])).toBeUndefined()

  expect(
    prioritizeLine(first + '<ul><li>React</li></ul>', ['React']),
  ).toBeUndefined()
})

test('只替换一处可定位的原文，输入内容按文字保存', () => {
  const first = '<p><strong>统计访问量。</strong></p>'

  const suggestion = replace(
    first + '<p>调整检索流程。</p>',
    first + '<p>调整检索流程（待补充）。</p>',
  )

  expect(changedSentences(suggestion).from).toEqual(['调整检索流程。'])

  const indices = editablePassages(suggestion)

  expect(indices).toEqual([1])

  const [field] = passageFields(String(suggestion.before), indices)

  expect(field.replace('展示 <摘要>。')).toBe(
    first + '<p>展示 &lt;摘要&gt;。</p>',
  )
})

test.each([
  '<p>参与联调。</p><p>参与联调。</p>',
  '<p><strong>参与联调。</strong></p>',
  '<p>编写接口。参与联调。</p>',
])('同文、局部句子和行内样式保留完整编辑器 %s', (html) => {
  const s = replace(html, html.replace('联调。', '联调（待补充）。'))

  expect(editablePassages(s)).toEqual([])
})
