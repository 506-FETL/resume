import type { TemplateResources } from './types'
import type { TemplateSource } from '@/modules/template/contracts/source'
import { create } from 'zustand'
import { createLeases } from './leases'
import { createCache } from './cache'
import { createRequests } from './requests'
import {
  exampleKey,
  templateKey,
} from '@/modules/template/contracts/catalog-keys'
import { createCatalogActions } from './catalog'

export function createTemplateResourceStore(source: TemplateSource) {
  const { retain, has } = createLeases(source)
  const update = createCache(has)
  const load = createRequests()

  return create<TemplateResources>((set, get) => {
    return {
      ...createCatalogActions(source, set, get),
      definitions: {},
      examples: {},
      retainDefinition: (ref) =>
        retain(
          `definition:${templateKey(ref)}`,
          `template:${templateKey(ref)}`,
        ),
      retainExample: (ref) =>
        retain(`example:${exampleKey(ref)}`, `example:${exampleKey(ref)}`),
      loadDefinition: (ref, force) => {
        const key = templateKey(ref)

        return load(
          `definition:${key}`,
          get().definitions[key],
          () => source.getTemplateVersion(ref, { force }),
          (value) =>
            set((state) => ({
              definitions: update(state.definitions, key, value, 'definition'),
            })),
          force,
        )
      },
      loadExample: (ref, force) => {
        const key = exampleKey(ref)

        return load(
          `example:${key}`,
          get().examples[key],
          () => source.getExample(ref, { force }),
          (value) =>
            set((state) => ({
              examples: update(state.examples, key, value, 'example'),
            })),
          force,
        )
      },
    }
  })
}
