import type { TemplateRef } from './definition-schema'
import {
  type ResumeTemplateBinding,
  resolveResumeTemplateBinding,
} from '@/modules/resume/contracts/schema/template-binding'
import { templateRefSchema, TemplateResolutionError } from './definition-schema'

export function resolveTemplateReference(binding: unknown): TemplateRef {
  try {
    const { templateId, templateVersion } =
      resolveResumeTemplateBinding(binding)

    return { templateId, templateVersion }
  } catch {
    throw new TemplateResolutionError(
      'INVALID_BINDING',
      '简历模板引用无效，请从模板库新建简历',
    )
  }
}

export function toTemplateBinding(ref: TemplateRef): ResumeTemplateBinding {
  return { source: 'official', ...templateRefSchema.parse(ref) }
}
