import type { ResumeTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'
import { useResumeTemplateStore } from '@/modules/template/store'

export function preloadTemplate(binding?: ResumeTemplateBinding) {
  if (!binding) return

  useResumeTemplateStore.getState().loadDefinition({
    templateId: binding.templateId,
    templateVersion: binding.templateVersion,
  })
}
