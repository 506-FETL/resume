import { useQuery } from '@tanstack/react-query'
import { workspaceQueryClient } from '@/lib/data/query-client'
import { definitionQuery } from '@/modules/template/store'
import type { TemplateDefinition } from '@/modules/template/domain/definition-schema'
import type { ResourceState } from '@/modules/template/store'
import { useCallback, useMemo } from 'react'
import { useTemplateImageStore } from '@/modules/template/store/images'
import { useTemplateAssets } from '@/modules/template/ui/runtime/use-template-assets'
import { resolveTemplateReference } from '@/modules/template/domain/binding'
import { asTemplateError } from '@/modules/template/domain/definition-schema'

export function useResolvedResumeTemplate({
  binding,
  definition,
  enabled = true,
  assetUrls: suppliedAssetUrls,
}: {
  binding?: unknown
  definition?: TemplateDefinition | null
  enabled?: boolean
  assetUrls?: ReadonlyMap<string, string>
}) {
  const request = useMemo(() => {
    if (!enabled || definition) return {}

    try {
      return { ref: resolveTemplateReference(binding) }
    } catch (error) {
      return { error: asTemplateError(error) }
    }
  }, [enabled, definition, binding])

  const { data, error, refetch } = useQuery(
    definitionQuery(request.ref),
    workspaceQueryClient,
  )

  const readyDefinition = enabled ? (definition ?? data ?? null) : null

  // 每份文档在进入分页之前加载一次；测量、展示与打印副本共用同一 URL 映射。
  const {
    status: assetStatus,
    error: assetError,
    retry: retryAssets,
    assetUrls: loadedAssetUrls,
  } = useTemplateAssets(
    useTemplateImageStore,
    suppliedAssetUrls ? null : readyDefinition,
  )

  const resource = useMemo<ResourceState<TemplateDefinition>>(() => {
    if (!enabled) return { status: 'idle' }
    if (request.error || error)
      return { status: 'error', error: request.error ?? asTemplateError(error) }
    if (assetStatus === 'error') return { status: 'error', error: assetError! }
    if (!readyDefinition || assetStatus !== 'ready')
      return { status: 'loading' }

    return { status: 'ready', data: readyDefinition }
  }, [enabled, request.error, error, readyDefinition, assetStatus, assetError])

  const retry = useCallback(async () => {
    if (readyDefinition) retryAssets()
    else await refetch()
  }, [readyDefinition, retryAssets, refetch])

  return {
    resource,
    assetUrls: suppliedAssetUrls ?? loadedAssetUrls,
    retry: request.ref || readyDefinition ? retry : undefined,
  }
}
