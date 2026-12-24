// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { normalizeResumeFormData } from '@/modules/resume/contracts/schema/normalize'
import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import type { VariantChange } from '@/modules/resume/contracts/schema/variant/types'
import { applyVariantChange } from '@/modules/resume/domain/variant/apply-changes'
import {
  buildEditableView,
  formatJdSnippet,
  computeMatchRate,
} from '../editable-view'
import { parseVariantResponse } from '../parse-response'

const snapshot = normalizeResumeFormData({
  basics: { name: '林' },
  work_experience: {
    items: [
      { entryId: 'work', workInfo: '开发前端系统', companyName: '甲公司' },
    ],
  },
  internship_experience: { items: [{ internshipInfo: 'TypeScript' }] },
  project_experience: { items: [{ projectInfo: 'Vue' }] },
  campus_experience: { items: [{ campusInfo: 'Java' }] },
  self_evaluation: { content: '编写技术文档' },
}) as PersistedResumeSnapshot

const [entry] = snapshot.work_experience.items

const change: VariantChange = {
  section: 'work_experience',
  fieldPath: 'description',
  itemId: entry.entryId,
  before: entry.workInfo,
  after: '开发前端平台',
  matchedKeywords: ['开发'],
  reason: '表达准确',
}

const parse = (changes: unknown[], strict = true) =>
  parseVariantResponse(JSON.stringify({ changes }), { strict, snapshot })
    .changes

it('模型视图排除姓名、公司等事实字段；岗位短文合并空白并标明截断', () => {
  const view = buildEditableView(snapshot)

  expect(view.work_experience).toEqual([
    { id: entry.entryId, description: entry.workInfo },
  ])

  expect(view).not.toHaveProperty('basics')
  expect(computeMatchRate([], snapshot)).toBe(0)

  expect(
    computeMatchRate(['TYPESCRIPT', 'vue', 'Java', 'React', ''], snapshot),
  ).toBe(3 / 5)

  expect(formatJdSnippet(' \n 前端  开发 ', 3)).toBe('前端 …')
  expect(formatJdSnippet(' \n 前端  开发 ')).toBe('前端 开发')
})

it('流式解析跳过不完整和越界内容，严格模式先验证目标和原文再过滤', () => {
  const invalid = { ...change, fieldPath: 'companyName' }
  const same = { ...change, after: change.before }
  const long = { ...change, after: '展开描述'.repeat(5) }

  expect(parse([invalid, same, long, change], false)).toEqual([change])
  expect(() => parse([invalid])).toThrow(/格式或路径无效/)

  expect(() => parse([{ ...same, before: '不符', after: '不符' }])).toThrow(
    /原文不匹配/,
  )

  expect(() => parse([same, long, change])).toThrow(/改写无效/)
  expect(parse(Array.from({ length: 16 }, () => change))).toHaveLength(15)
})

it('写回必须唯一命中条目标识，缺失栏目或重复条目均拒绝', () => {
  const repeated = {
    ...snapshot,
    work_experience: { ...snapshot.work_experience, items: [entry, entry] },
  }

  expect(() => buildEditableView(repeated)).toThrow(/entryId/)
  expect(() => applyVariantChange(repeated, change)).toThrow(/重复/)
  expect(() => applyVariantChange({}, change)).toThrow(/板块不存在/)

  expect(() =>
    applyVariantChange(snapshot, { ...change, fieldPath: 'companyName' }),
  ).toThrow(/路径无效/)

  const next = applyVariantChange(snapshot, change)

  expect(next.work_experience.items[0]).toMatchObject({
    companyName: '甲公司',
    workInfo: '开发前端平台',
  })

  expect(entry.workInfo).toBe('开发前端系统')
  expect(next.self_evaluation).toBe(snapshot.self_evaluation)
})
