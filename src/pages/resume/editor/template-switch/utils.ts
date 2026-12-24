import { resumeReferenceDate } from '@/modules/resume/contracts/history'
import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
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

/** 直接保留完整签名，避免短哈希碰撞允许过期预览写入。 */
export function createTemplateSwitchContentKey(
  snapshot: PersistedResumeSnapshot,
  binding: ResumeTemplateBinding,
  referenceDate = templateSwitchReferenceDate(),
): string {
  const content = { ...snapshot, templateBinding: undefined }

  return JSON.stringify([templateBindingKey(binding), referenceDate, content])
}
