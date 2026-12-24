import type { TemplateRef } from './identity'
import type { CatalogQuery, ExampleRef } from './source'

export const CATALOG_TTL_MS = 5 * 60 * 1000

export const CATALOG_PAGE_SIZE = 12

export function templateKey(ref: TemplateRef): string {
  return `${ref.templateId}@${ref.templateVersion}`
}

export function exampleKey(ref: ExampleRef): string {
  return `${ref.exampleId}@${ref.version}`
}

export function catalogQueryKey(query: CatalogQuery = {}): string {
  return JSON.stringify([
    query.style || null,
    query.layout || null,
    query.offset ?? 0,
  ])
}
