import { publicTemplateTransport } from './transport/transport'
import { createRemoteTemplateSource } from './transport/remote'

export const resumeTemplateSource = createRemoteTemplateSource(
  publicTemplateTransport,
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
