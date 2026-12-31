import type { TemplateSource } from '@/modules/template/contracts/source'
import { resolveTemplateReference } from '../../domain/binding'

export async function resolveTemplate(
  source: TemplateSource,
  binding: unknown,
) {
  return source.getTemplateVersion(resolveTemplateReference(binding))
}
