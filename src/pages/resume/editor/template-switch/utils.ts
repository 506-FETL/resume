import { resumeReferenceDate } from '@/modules/resume/contracts/history'
import type { ResumeTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'

export function templateBindingKey(
  binding: ResumeTemplateBinding | null | undefined,
): string {
  return binding
    ? `${binding.source}:${binding.templateId}@${binding.templateVersion}`
    : ''
}

export function sameTemplateBinding(
  a: ResumeTemplateBinding | null | undefined,
  b: ResumeTemplateBinding | null | undefined,
): boolean {
  return templateBindingKey(a) === templateBindingKey(b)
}

export function templateSwitchReferenceDate(): string {
  return resumeReferenceDate(new Date())
}
