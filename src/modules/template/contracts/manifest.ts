import type { TemplateDefinition } from '@/modules/template/contracts/definition'

export type { TemplateDefinition }

export type { TemplateRef } from './identity'

export interface PublishedTemplateManifest {
  schemaVersion: 3
  templateId: string
  templateVersion: number
  definition: TemplateDefinition
  assets: TemplateDefinition['assets']
}
