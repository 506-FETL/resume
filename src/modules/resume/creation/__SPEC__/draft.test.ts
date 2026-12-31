// @vitest-environment jsdom
import { expect, test, vi } from 'vitest'
import { loadImportDraft, saveImportDraft } from '../adapters/drafts'
import {
  creationName,
  importedVisibility,
  importReady,
  resumeDraftStep,
} from '../utils'
import {
  createBlankResume,
  parseResumeText,
} from '@/modules/import/domain/parse'
import type { ImportDraft } from '@/modules/resume/creation/contracts/drafts'

const db = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), delete: vi.fn() }))

vi.mock('idb', () => ({ openDB: async () => db }))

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

test('首页和创建弹窗复用本机草稿，保存和清除只更新当前账户的缓存', async () => {
  const draft = { ...empty, sourceText: '导入内容' }

  db.get.mockResolvedValueOnce(null).mockResolvedValueOnce(draft)
  expect(await loadImportDraft('account:a')).toBeNull()
  await saveImportDraft('account:a', draft)
  expect(await loadImportDraft('account:a')).toEqual(draft)
  expect(await loadImportDraft('account:b')).toMatchObject(draft)
  await saveImportDraft('account:a', null)
  expect(await loadImportDraft('account:a')).toBeNull()
  expect(await loadImportDraft('account:b')).toMatchObject(draft)
  expect(db.get).toHaveBeenCalledTimes(2)
})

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
      operationId: 'existing',
      selectedTemplate: {
        name: '模板',
        template: { templateId: 'style', templateVersion: 1 },
        example: { exampleId: 'one', version: 1 },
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
