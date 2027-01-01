import type { ResumeTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'
import { resumeTemplateSource } from '@/modules/template/adapters/source'
import { TemplateResolutionError } from '../domain/errors'
import { resolveTemplate } from './runtime/resolve-template'

export async function resolveDefaultTemplateBinding(): Promise<ResumeTemplateBinding> {
  const entry = await resumeTemplateSource.getTemplateCatalogEntry('default')

  if (!entry?.listed)
    throw new TemplateResolutionError(
      'VERSION_NOT_FOUND',
      '默认模板尚未发布，请稍后重试',
    )

  return {
    source: 'official',
    templateId: entry.item.templateId,
    templateVersion: entry.item.currentVersion,
  }
}

export async function getTemplateCreationDefaults(
  selected?: ResumeTemplateBinding,
) {
  const binding = selected ?? (await resolveDefaultTemplateBinding())
  const definition = await resolveTemplate(resumeTemplateSource, binding)

  return { binding, appearance: definition.appearanceDefaults }
}
