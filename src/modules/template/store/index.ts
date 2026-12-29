import type { ResourceState, TemplateResources } from './types'
import type { TemplateSource } from '@/modules/template/contracts/source'
import { create } from 'zustand'
import { resumeTemplateSource } from '@/modules/template/adapters/source'
import { asTemplateError } from '@/modules/template/domain/errors'
import {
  exampleKey,
  templateKey,
} from '@/modules/template/contracts/catalog-keys'
import { createCatalogActions } from './catalog'

export type { ResourceState, TemplateResources } from './types'

export const IDLE_RESOURCE = { status: 'idle' } as const

// 官方模板和示例以不可变版本为键；磁盘配额和离线回退由资源适配器处理。
function load<T>(
  get: () => ResourceState<T> | undefined,
  read: () => Promise<T>,
  set: (value: ResourceState<T>) => void,
  force = false,
) {
  const current = get()

  if (!force && current?.status === 'ready') return Promise.resolve()
  if (!force && current?.status === 'loading' && current.promise)
    return current.promise

  const loading: ResourceState<T> = { status: 'loading' }

  const promise = Promise.resolve()
    .then(read)
    .then(
      (data) => {
        if (get() === loading) set({ status: 'ready', data })
      },
      (error: unknown) => {
        if (get() === loading)
          set({ status: 'error', error: asTemplateError(error) })
      },
    )

  loading.promise = promise
  set(loading)

  return promise
}

export function createTemplateResourceStore(source: TemplateSource) {
  return create<TemplateResources>((set, get) => ({
    ...createCatalogActions(source, set, get),
    definitions: {},
    examples: {},
    loadDefinition(ref, force) {
      const key = templateKey(ref)

      return load(
        () => get().definitions[key],
        () => source.getTemplateVersion(ref, { force }),
        (value) =>
          set(({ definitions }) => ({
            definitions: { ...definitions, [key]: value },
          })),
        force,
      )
    },
    loadExample(ref, force) {
      const key = exampleKey(ref)

      return load(
        () => get().examples[key],
        () => source.getExample(ref, { force }),
        (value) =>
          set(({ examples }) => ({ examples: { ...examples, [key]: value } })),
        force,
      )
    },
  }))
}

export const useResumeTemplateStore =
  createTemplateResourceStore(resumeTemplateSource)
