import { bindCloudResumeReads } from '@/modules/resume/adapters/supabase/cloud-reads'
import { resolveTemplateBinding } from '@/modules/template/application/lazy-defaults'

export const {
  readCloudResume,
  readSavedResumePreview,
  readSavedResumeSource,
  ensureCloudResumeTemplateBinding,
} = bindCloudResumeReads(resolveTemplateBinding)
