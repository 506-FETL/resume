import type { CloudDraftBody } from '../../contracts/variant-draft'
import { RENDER_FIELDS } from '../../contracts/persisted-fields'
import type { PersistedResumeSnapshot } from '../../contracts/schema/persisted'
import { readResumeListTemplateBinding } from '../../contracts/schema/template-binding'

export function renderFields(snapshot: Partial<PersistedResumeSnapshot>) {
  return Object.fromEntries(
    RENDER_FIELDS.map((field) => [
      field,
      snapshot[field === 'template_binding' ? 'templateBinding' : field] ??
        null,
    ]),
  )
}

export function readRenderedSnapshot(
  record: Record<string, unknown>,
): CloudDraftBody {
  const templateBinding = readResumeListTemplateBinding(record.template_binding)

  if (!templateBinding) throw new Error('简历模板引用无效')

  const fields = Object.fromEntries(
    RENDER_FIELDS.filter((key) => key !== 'template_binding').map((key) => [
      key,
      record[key],
    ]),
  )

  return { ...fields, templateBinding }
}
