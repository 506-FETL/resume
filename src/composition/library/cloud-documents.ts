import { bindCloudResumeReads } from '@/composition/resume/content/cloud-reads'
import { resolveTemplateBinding } from '@/composition/template/lazy-defaults'

export const {
  readCloudResume,
  readSavedResumePreview,
  readSavedResumeSource,
  ensureCloudResumeTemplateBinding,
} = bindCloudResumeReads(resolveTemplateBinding)
