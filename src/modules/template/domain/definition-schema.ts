import type { TemplateDefinition } from '@/modules/template/contracts/definition'
import type { TemplateRef } from '../contracts/identity'
import { TemplateResolutionError } from './errors'

export { templateRefSchema } from '../contracts/identity'

export { asTemplateError, TemplateResolutionError } from './errors'

export type * from '@/modules/template/contracts/definition'

export type { TemplateRef } from '../contracts/identity'

const capabilities = new Set([
  'flow',
  'local-grid',
  'vector-shapes',
  'skill-meter',
  'images',
  'page-regions',
  'page-background',
  'photo',
  'display-bindings',
  'item-parity',
  'rich-text-styles',
])

// 只渲染官方发布的不可变定义，浏览器校验版本和渲染器支持的能力。
export function readPublishedDefinition(
  input: unknown,
  ref: TemplateRef,
): TemplateDefinition {
  const definition = input as TemplateDefinition

  if (
    definition?.schemaVersion !== 3 ||
    definition.renderContract !== 'declarative-page@1' ||
    !Array.isArray(definition.document) ||
    !Array.isArray(definition.page?.regions) ||
    !Array.isArray(definition.assets) ||
    !Array.isArray(definition.capabilities) ||
    definition.capabilities.some((name) => !capabilities.has(name))
  )
    throw new TemplateResolutionError(
      'UNSUPPORTED_CAPABILITY',
      '模板格式不受支持',
    )

  if (
    definition.templateId !== ref.templateId ||
    definition.version !== ref.templateVersion
  )
    throw new TemplateResolutionError(
      'REFERENCE_MISMATCH',
      '模板版本与请求不一致',
    )

  return definition
}
