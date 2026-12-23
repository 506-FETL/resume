import { z } from 'zod'
import { DEFAULT_ORDER } from '@/modules/resume/contracts/fields'
import { resumeSchema } from '@/modules/resume/contracts/schema/form'
import { resumeTypeEnum } from '@/modules/resume/contracts/schema/persisted'
import { visibilityFormsSchema } from '@/modules/resume/contracts/schema/visibility'
import { normalizeThemeConfig } from '@/modules/resume/contracts/schema/config/theme'
import { normalizeFontConfig } from '@/modules/resume/contracts/schema/config/font'
import { normalizeSpacingConfig } from '@/modules/resume/contracts/schema/config/spacing'
import { resolveResumeTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'
import { notifyResumeReadChanged } from '@/modules/resume/application/read-events'
import { getDB } from './database'
import { generateResumeId } from '../mutations'
import type { ReadOfflineResume } from '../queries'

const backupSchema = z.object({
  format: z.literal('gresume-v1'),
  display_name: z.string().trim().min(1),
  description: z.string().nullish(),
  type: resumeTypeEnum,
  data: resumeSchema.extend({
    order: z
      .array(z.enum(DEFAULT_ORDER))
      .refine(
        (ids) =>
          ids[0] === 'basics' &&
          ids.length === DEFAULT_ORDER.length &&
          new Set(ids).size === ids.length,
      ),
    visibility: visibilityFormsSchema,
    templateBinding: z.unknown(),
    theme: z.unknown(),
    font: z.unknown(),
    spacing: z.unknown(),
  }),
})

export function parseBackup(json: string) {
  try {
    const { display_name, description, type, data } = backupSchema.parse(
      JSON.parse(json),
    )

    const appearance = {
      theme: normalizeThemeConfig(data.theme),
      font: normalizeFontConfig(data.font),
      spacing: normalizeSpacingConfig(data.spacing),
    }

    return {
      display_name,
      description: description ?? '',
      type,
      data: {
        ...data,
        type,
        ...appearance,
        templateBinding: resolveResumeTemplateBinding(data.templateBinding),
      },
    }
  } catch {
    throw new Error('备份格式不正确，请选择从 GResume 下载的 JSON 文件。')
  }
}

export async function exportOfflineResume(read: ReadOfflineResume, id: string) {
  const source = await read(id)

  if (!source) throw new Error('找不到这份本地简历')

  const { display_name, description, type, data } = source

  const json = JSON.stringify({
    format: 'gresume-v1',
    display_name,
    description,
    type,
    data,
  })

  parseBackup(json)

  return json
}

export async function downloadBackup(read: ReadOfflineResume, id: string) {
  const content = await exportOfflineResume(read, id)
  const blob = new Blob([content], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')

  link.href = url
  link.download = 'GResume-' + new Date().toISOString().slice(0, 10) + '.json'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 30000)
}

export async function importOfflineResume(json: string, signal?: AbortSignal) {
  const backup = parseBackup(json)
  const db = await getDB()

  signal?.throwIfAborted()

  const now = new Date().toISOString()
  const resume_id = generateResumeId()

  await db.add('resumes', {
    ...backup,
    resume_id,
    created_at: now,
    updated_at: now,
  })

  notifyResumeReadChanged(resume_id)

  return resume_id
}

export async function restoreBackup(
  read: ReadOfflineResume,
  file: File,
  signal: AbortSignal,
) {
  if (file.size > 10 * 1024 * 1024) throw new Error('备份文件不能超过 10 MB')

  const id = await importOfflineResume(await file.text(), signal)
  const item = await read(id)

  if (!item) throw new Error('无法读回还原的简历，请检查简历库。')

  return item
}
