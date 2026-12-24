import type { TemplateDefinition } from '../../domain/definition-schema'
import type {
  ResourceOptions,
  TemplateSource,
} from '@/modules/template/contracts/source'
import { resolveTemplateReference } from '../../domain/binding'
import {
  parseTemplateDefinition,
  TemplateResolutionError,
} from '../../domain/definition-schema'

export async function resolveTemplate(
  source: TemplateSource,
  binding: unknown,
  options?: ResourceOptions,
): Promise<TemplateDefinition> {
  const ref = resolveTemplateReference(binding)

  const definition = parseTemplateDefinition(
    await source.getTemplateVersion(ref, options),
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
