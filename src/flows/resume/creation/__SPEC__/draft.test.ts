// @vitest-environment jsdom
import { expect, test } from 'vitest'
import {
  creationName,
  importedVisibility,
  importReady,
  mergeTemplateOptions,
  resumeDraftStep,
} from '../utils'
import {
  createBlankResume,
  parseResumeText,
} from '@/modules/import/domain/parse'
import type { ImportDraft } from '@/modules/optimization/domain/preparation/types'
import type { TemplateCatalogItem } from '@/modules/template/adapters/source/types'

const empty: ImportDraft = {
  displayName: '',
  description: '',
  sourceText: '',
  sourceName: '粘贴内容',
  content: null,
  unassignedText: '',
  warnings: [],
  profile: 'graduate',
  updatedAt: '2026-01-01',
}

test('恢复创建向导时按已保存内容回到对应步骤，不跳过导入核对或重复创建', () => {
  const text = {
    ...empty,
    sourceName: '研发简历.DOCX',
    sourceText: '姓名：林晓',
  }

  const { content } = parseResumeText(text.sourceText)
  const review: ImportDraft = { ...text, content, contentSource: 'import' }

  expect(resumeDraftStep(empty)).toBe('choose')
  expect(resumeDraftStep(text)).toBe('import')
  expect(resumeDraftStep(review)).toBe('review')
  expect(importReady({ ...review, content: createBlankResume() })).toBe(false)
  expect(importReady(review)).toBe(true)
  expect(creationName(review)).toBe('研发简历')
  expect(creationName({ ...review, sourceName: '粘贴内容' })).toBe('我的简历')

  expect(resumeDraftStep({ ...review, contentSource: 'profile' })).toBe(
    'template',
  )

  expect(
    resumeDraftStep({
      ...review,
      creation: {
        operationId: 'retry',
        mode: 'local',
        displayName: '研发简历',
        submitted: true,
      },
    }),
  ).toBe('details')
})

test('导入仅显示有内容的栏目，空富文本和隐藏标签不算内容，薪资和公开标签可单独显示', () => {
  const { content } = parseResumeText(
    '工作经历\n海风公司 | 开发工程师\n维护前端',
  )

  content.self_evaluation.content = '<p><br></p>'
  content.hobbies.hobbies = [{ entryId: 'h', name: '长跑', hidden: true }]

  expect(importedVisibility(content)).toMatchObject({
    work_experience: false,
    job_intent: true,
    self_evaluation: true,
    hobbies: true,
  })

  content.job_intent.expectedSalary = 10000
  content.hobbies.hobbies[0].hidden = false
  content.skill_specialty.skills = [
    {
      entryId: 's',
      hidden: false,
      label: '速写',
      proficiencyLevel: '熟练',
      displayType: 'text',
    },
  ]
  content.honors_certificates.certificates = [
    { entryId: 'c', hidden: false, name: '教师资格证' },
  ]

  expect(importedVisibility(content)).toMatchObject({
    job_intent: false,
    skill_specialty: false,
    honors_certificates: false,
    hobbies: false,
  })
})

const example = { exampleId: 'graduate', version: 1 }

function template(
  templateId: string,
  currentVersion: number,
): TemplateCatalogItem {
  return {
    schemaVersion: 3,
    renderContract: 'declarative-page@1',
    previews: [],
    templateId,
    name: templateId,
    description: '',
    currentVersion,
    category: { style: '简约', layout: '单栏' },
    defaultExample: example,
    examples: [],
  }
}

test('恢复指定模板后迟到的目录页不能覆盖已选版本，其他模板仍可刷新或新增', () => {
  const selected = {
    template: { templateId: 'classic', templateVersion: 3 },
    name: '经典',
    example,
  }

  const current = [template('classic', 3), template('simple', 1)]

  const incoming = [
    template('classic', 2),
    template('simple', 2),
    template('new', 1),
  ]

  expect(mergeTemplateOptions(current, incoming, selected)).toEqual([
    current[0],
    incoming[1],
    incoming[2],
  ])

  expect(mergeTemplateOptions(current, incoming)).toEqual(incoming)
  expect(current[0].currentVersion).toBe(3)

  expect(resumeDraftStep({ ...empty, selectedTemplate: selected })).toBe(
    'details',
  )
})
