import {
  type ORDERType,
  DEFAULT_ORDER,
} from '@/modules/resume/contracts/fields'
import type { ResumeSchema } from '@/modules/resume/contracts/schema/form'
import { DEFAULT_VISIBILITY } from '@/modules/resume/contracts/schema/visibility'
import type {
  CreationTemplateSelection,
  ImportDraft,
} from '@/modules/resume/creation/contracts/drafts'
import type { TemplateCatalogItem } from '@/modules/template/contracts/source'
import { resumeHtmlToText } from '@/lib/html/resume-text'
import { hasResumeContent } from '@/modules/import/application/mapping-service'
import type { CreationStep } from './types'
import { REVIEW_MODULES } from './const'

export function creationName(draft: ImportDraft) {
  if (draft.contentSource === 'profile' || draft.contentSource === 'template')
    return '示例简历'

  if (draft.contentSource === 'import' && draft.sourceName !== '粘贴内容')
    return (
      draft.sourceName
        .replace(/\.(pdf|docx)$/i, '')
        .trim()
        .slice(0, 50) || '我的简历'
    )

  return '我的简历'
}

export function resumeDraftStep(draft: ImportDraft): CreationStep {
  if (draft.creation || draft.selectedTemplate) return 'details'
  if (draft.content && draft.contentSource && draft.contentSource !== 'import')
    return 'template'
  if (draft.content) return 'review'
  if (draft.sourceText) return 'import'

  return 'choose'
}

export function populatedSections(content: ResumeSchema): ORDERType[] {
  return REVIEW_MODULES.filter((module) => {
    if (module.section === 'basics') return true

    const section = content[module.section] as unknown as Record<
      string,
      unknown
    >

    const rows = module.arrayKey
      ? (section[module.arrayKey] as Record<string, unknown>[])
      : [section]

    return rows.some((row) =>
      module.fields.some((field) => {
        const value = row[field.key]

        if (Array.isArray(value)) return value.some(Boolean)

        return (
          typeof value === 'string' &&
          value !== '不填' &&
          resumeHtmlToText(value).trim().length > 0
        )
      }),
    )
  }).map((module) => module.section)
}

export function importedVisibility(content: ResumeSchema) {
  const populated = new Set(populatedSections(content))
  const hidden = { ...DEFAULT_VISIBILITY }

  if (
    content.job_intent.expectedSalary > 0 ||
    (content.job_intent.dateEntry && content.job_intent.dateEntry !== '不填')
  )
    populated.add('job_intent')
  if (content.skill_specialty.skills.some((item) => !item.hidden && item.label))
    populated.add('skill_specialty')
  if (
    content.honors_certificates.certificates.some(
      (item) => !item.hidden && item.name,
    )
  )
    populated.add('honors_certificates')
  if (content.hobbies.hobbies.some((item) => !item.hidden && item.name))
    populated.add('hobbies')

  for (const section of DEFAULT_ORDER) {
    if (section !== 'basics') hidden[section] = !populated.has(section)
  }

  return hidden
}

export function importReady(draft: ImportDraft) {
  return Boolean(draft.content && hasResumeContent(draft.content))
}

export function mergeTemplateOptions(
  current: TemplateCatalogItem[],
  incoming: TemplateCatalogItem[],
  selected?: CreationTemplateSelection,
) {
  const items = new Map(current.map((item) => [item.templateId, item]))

  for (const item of incoming) {
    const previous = items.get(item.templateId)

    // 目录页和精确条目分别缓存，迟到的旧目录页不能覆盖已恢复的版本。
    if (
      selected?.template.templateId === item.templateId &&
      previous?.currentVersion === selected.template.templateVersion &&
      item.currentVersion !== selected.template.templateVersion
    )
      continue

    items.set(item.templateId, item)
  }

  return [...items.values()]
}
