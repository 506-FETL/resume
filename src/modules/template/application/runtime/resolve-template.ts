import type { TemplateDefinition } from '../../domain/definition-schema'
import type { TemplateSource } from '@/modules/template/contracts/source'
import { resolveTemplateReference } from '../../domain/binding'
import { TemplateResolutionError } from '../../domain/definition-schema'

export async function resolveTemplate(
  source: TemplateSource,
  binding: unknown,
): Promise<TemplateDefinition> {
  const ref = resolveTemplateReference(binding)

  const definition = await source.getTemplateVersion(ref)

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
