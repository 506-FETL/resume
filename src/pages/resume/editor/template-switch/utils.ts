import type {
  PersistedResumeSnapshot,
  ResumeTemplateBinding,
} from '@/modules/resume/contracts/snapshot'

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
  return new Date().toISOString().slice(0, 10)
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
