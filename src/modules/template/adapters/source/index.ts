import { publicTemplateResources } from './resources/public-resources'
import { createRemoteTemplateSource } from './transport/remote'

export const resumeTemplateSource = createRemoteTemplateSource(
  publicTemplateResources,
)

export type {
  CatalogFacets,
  CatalogPage,
  CatalogQuery,
  ExampleRef,
  ResumeExample,
  TemplateCatalogItem,
  TemplateSource,
} from './types'
