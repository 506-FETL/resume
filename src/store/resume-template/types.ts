import type { CatalogState } from './catalog'
import type {
  TemplateDefinition,
  TemplateRef,
} from '@/modules/template/contracts/manifest'
import type { TemplateResolutionError } from '@/modules/template/contracts/errors'
import type {
  ExampleRef,
  ResumeExample,
  TemplateCatalogItem,
} from '@/modules/template/contracts/source'

export type ResourceState<T> =
  | { status: 'idle' }
  | { status: 'loading'; requestId: number }
  | { status: 'ready'; data: T }
  | { status: 'error'; error: TemplateResolutionError }

export interface TemplateResources extends CatalogState<TemplateCatalogItem> {
  definitions: Record<string, ResourceState<TemplateDefinition>>
  examples: Record<string, ResourceState<ResumeExample>>
  retainDefinition: (ref: TemplateRef) => () => void
  retainExample: (ref: ExampleRef) => () => void
  loadDefinition: (ref: TemplateRef, force?: boolean) => Promise<void>
  loadExample: (ref: ExampleRef, force?: boolean) => Promise<void>
}
