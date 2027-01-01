import type { TemplateDefinition } from './definition-schema'
import { z } from 'zod'
import isEqual from 'es-toolkit/compat/isEqual'
import {
  readPublishedDefinition,
  TemplateResolutionError,
} from './definition-schema'
import type { PublishedTemplateManifest } from '../contracts/manifest'

export type { PublishedTemplateManifest } from '../contracts/manifest'

const envelope = z
  .object({
    schemaVersion: z.literal(3),
    templateId: z.string(),
    templateVersion: z.number().int().positive(),
    definition: z.unknown(),
    assets: z.array(z.unknown()).max(32),
  })
  .strict()

export function parseSharedTemplateDefinition(
  input: unknown,
): TemplateDefinition {
  const parsed = envelope.safeParse(input)

  if (!parsed.success)
    throw new TemplateResolutionError('INVALID_DEFINITION', '分享模板快照无效')

  const definition = readPublishedDefinition(
    parsed.data.definition,
    parsed.data,
  )

  if (!isEqual(parsed.data.assets, definition.assets)) {
    throw new TemplateResolutionError(
      'REFERENCE_MISMATCH',
      '分享模板快照版本或素材清单不一致',
    )
  }

  return definition
}

export function serializeTemplateForShare(
  definition: TemplateDefinition,
): PublishedTemplateManifest {
  const snapshot = structuredClone(definition)

  return {
    schemaVersion: 3,
    templateId: definition.templateId,
    templateVersion: definition.version,
    definition: snapshot,
    assets: snapshot.assets,
  }
}
