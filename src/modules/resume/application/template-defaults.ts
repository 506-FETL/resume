import type { ResumeAppearanceConfig } from '../contracts/schema/config/appearance'
import type { ResumeTemplateBinding } from '../contracts/schema/template-binding'

interface TemplateDefaults {
  resolveBinding(value: unknown): Promise<ResumeTemplateBinding>
  creationDefaults(binding?: ResumeTemplateBinding): Promise<{
    binding: ResumeTemplateBinding
    appearance: ResumeAppearanceConfig
  }>
}

let defaults: TemplateDefaults | undefined

export function configureTemplateDefaults(port: TemplateDefaults) {
  defaults = port
}

export function templateDefaults() {
  if (!defaults) throw new Error('尚未配置简历模板来源')

  return defaults
}
