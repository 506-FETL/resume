import type { TemplateDefinition } from '../domain/declarative/types'

export type { TemplateDefinition }

export type { TemplateRef } from '../domain/definition-schema'

export interface PublishedTemplateManifest {
  schemaVersion: 3
  templateId: string
  templateVersion: number
  definition: TemplateDefinition
  assets: TemplateDefinition['assets']
}
