import { queryOptions, skipToken } from '@tanstack/react-query'
import { resumeTemplateSource } from '@/modules/template/adapters/source'
import type { TemplateRef } from '@/modules/template/contracts/manifest'
import { catalogQuery } from './catalog'
import { templateIdSchema } from '@/modules/template/contracts/identity'
import type {
  CatalogQuery,
  ExampleRef,
} from '@/modules/template/contracts/source'
import {
  CATALOG_TTL_MS,
  exampleKey,
  templateKey,
} from '@/modules/template/contracts/catalog-keys'
import type { TemplateResolutionError } from '@/modules/template/contracts/errors'

export type ResourceState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; data: T }
  | { status: 'error'; error: TemplateResolutionError }

export function definitionQuery(ref?: TemplateRef | null) {
  return queryOptions({
    queryKey: ['template-definition', ref && templateKey(ref)],
    queryFn: ref
      ? () =>
          resumeTemplateSource.getTemplateVersion({
            templateId: ref.templateId,
            templateVersion: ref.templateVersion,
          })
      : skipToken,
    staleTime: Infinity,
    networkMode: 'always',
  })
}

export function exampleQuery(ref: ExampleRef) {
  return queryOptions({
    queryKey: ['template-example', exampleKey(ref)],
    queryFn: () => resumeTemplateSource.getExample(ref),
    staleTime: Infinity,
    networkMode: 'always',
  })
}

export function catalogEntryQuery(id?: string) {
  return queryOptions({
    queryKey: ['template-entry', id],
    queryFn: id
      ? () => resumeTemplateSource.getTemplateCatalogEntry(id)
      : skipToken,
    staleTime: CATALOG_TTL_MS,
    networkMode: 'always',
  })
}

export function fullCatalogQuery(filters: CatalogQuery = {}) {
  return catalogQuery('full', resumeTemplateSource.listTemplatePage, filters)
}

export function linkedTemplateQuery(params: URLSearchParams, visit: string) {
  const ids = params.getAll('preview')

  const id =
    ids.length === 1 ? templateIdSchema.safeParse(ids[0]).data : undefined

  return queryOptions({
    queryKey: ['template-link', id, visit] as const,
    queryFn: id
      ? async () => {
          const entry = await resumeTemplateSource.getTemplateCatalogEntry(id, {
            force: true,
          })

          if (!entry?.listed || entry.item.templateId !== id) return null

          return entry.item
        }
      : skipToken,
    retryOnMount: false,
    networkMode: 'always',
    staleTime: CATALOG_TTL_MS,
  })
}
