import type { TemplateSource } from '@/modules/template/contracts/source'
import {
  readResumeListTemplateBinding,
  type ResumeTemplateBinding,
} from '@/modules/resume/contracts/schema/template-binding'
import { toTemplateBinding } from '../../domain/binding'
import { TemplateResolutionError } from '../../domain/definition-schema'
import { resolveTemplate } from './resolve-template'

/** 无有效引用的简历只在持久化读取边界补默认值，已绑定版本绝不自动替换。 */
export async function resolveDefaultTemplateBinding(
  binding: unknown,
  source: TemplateSource,
) {
  const existing = readResumeListTemplateBinding(binding)

  if (existing) return existing

  return (await templateCreationDefaults(source)).binding
}

export async function templateCreationDefaults(
  source: TemplateSource,
  selected?: ResumeTemplateBinding,
) {
  const binding =
    selected ??
    toTemplateBinding((await getDefaultTemplateSelection(source)).template)

  const definition = await resolveTemplate(source, binding)

  return { binding, appearance: definition.appearanceDefaults }
}

/** 默认入口也使用已发布目录中的精确版本，禁止本地写死定义。 */
export async function getDefaultTemplateSelection(source: TemplateSource) {
  const entry = await source.getTemplateCatalogEntry('default')

  if (entry?.listed && entry.item.templateId === 'default')
    return {
      template: {
        templateId: 'default',
        templateVersion: entry.item.currentVersion,
      },
      example: entry.item.defaultExample,
    }

  throw new TemplateResolutionError(
    'VERSION_NOT_FOUND',
    '默认模板尚未发布，请稍后重试',
  )
}
