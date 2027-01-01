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
import { getDB, type OfflineResumeRecord } from './database'
import { generateResumeId } from '../mutations'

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

export function parseBackup(input: unknown) {
  try {
    const { display_name, description, type, data } = backupSchema.parse(
      typeof input === 'string' ? JSON.parse(input) : input,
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

export function serializeBackup(
  source: Pick<
    OfflineResumeRecord,
    'display_name' | 'description' | 'type' | 'data'
  >,
) {
  const { display_name, description, type, data } = source

  const backup = {
    format: 'gresume-v1',
    display_name,
    description,
    type,
    data,
  }

  parseBackup(backup)

  return JSON.stringify(backup)
}

export async function importOfflineResume(json: string, signal?: AbortSignal) {
  const backup = parseBackup(json)
  const db = await getDB()

  signal?.throwIfAborted()

  const now = new Date().toISOString()
  const resume_id = generateResumeId()

  const item: OfflineResumeRecord = {
    ...backup,
    resume_id,
    created_at: now,
    updated_at: now,
  }

  await db.add('resumes', item)

  notifyResumeReadChanged(resume_id)

  return item
}
