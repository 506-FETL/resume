import type { PersistedResumeSnapshot } from '../../contracts/schema/persisted'
import type { ResumeTemplateBinding } from '../../contracts/schema/template-binding'
import {
  RESUME_PERSISTED_SELECTOR,
  RESUME_RENDER_SELECTOR,
} from '../../contracts/persisted-fields'
import { readProjection } from './get-by-id'

type SavedPreview = Partial<
  Omit<PersistedResumeSnapshot, 'templateBinding'>
> & {
  display_name?: string
  template_binding?: ResumeTemplateBinding
}

export function readSavedResumePreview(id: string) {
  return readProjection<SavedPreview>(
    id,
    `${RESUME_RENDER_SELECTOR},display_name`,
  )
}

export function readSavedResumeSource(id: string) {
  return readProjection(id, `${RESUME_PERSISTED_SELECTOR},display_name`)
}
