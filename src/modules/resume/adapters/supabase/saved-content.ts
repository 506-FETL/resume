import type { PersistedResumeSnapshot } from '../../contracts/schema/persisted'
import type { ResumeTemplateBinding } from '../../contracts/schema/template-binding'
import {
  RESUME_PERSISTED_SELECTOR,
  RESUME_RENDER_SELECTOR,
} from '../../contracts/persisted-fields'
import type { ReadResumeContent } from './get-by-id'

type SavedPreview = Partial<
  Omit<PersistedResumeSnapshot, 'templateBinding'>
> & {
  display_name?: string
  updated_at?: string | null
  template_binding?: ResumeTemplateBinding
}

export function readSavedResumePreview(read: ReadResumeContent, id: string) {
  return read<SavedPreview>(
    id,
    `${RESUME_RENDER_SELECTOR},display_name,updated_at`,
  )
}

export function readSavedResumeSource(read: ReadResumeContent, id: string) {
  return read(id, `${RESUME_PERSISTED_SELECTOR},display_name`)
}
