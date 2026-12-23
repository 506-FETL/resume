import { FORM_DATA_KEYS } from './fields'

export const RENDER_FIELDS = [
  ...FORM_DATA_KEYS,
  'order',
  'visibility',
  'type',
  'template_binding',
  'spacing',
  'font',
  'theme',
] as const

export const RESUME_RENDER_SELECTOR = RENDER_FIELDS.join(',')

export const RESUME_PERSISTED_FIELDS = [
  ...RENDER_FIELDS,
  'parent_resume_id',
  'linked_jd_text',
  'derived_metadata',
  'derived_status',
] as const

export const RESUME_PERSISTED_SELECTOR = RESUME_PERSISTED_FIELDS.join(',')
