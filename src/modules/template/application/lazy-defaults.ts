import {
  readResumeListTemplateBinding,
  type ResumeTemplateBinding,
} from '@/modules/resume/contracts/schema/template-binding'

export async function resolveTemplateBinding(value: unknown) {
  const existing = readResumeListTemplateBinding(value)

  if (existing) return existing

  const { resolveDefaultTemplateBinding } =
    await import('@/modules/template/application/default-selection')

  return resolveDefaultTemplateBinding(value)
}

export async function loadTemplateDefaults(selected?: ResumeTemplateBinding) {
  const { getTemplateCreationDefaults } =
    await import('@/modules/template/application/default-selection')

  return getTemplateCreationDefaults(selected)
}
