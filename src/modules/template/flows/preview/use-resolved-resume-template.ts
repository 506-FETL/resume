import { useQuery, skipToken } from '@tanstack/react-query'
import { workspaceQueryClient } from '@/lib/data/query-client'
import { definitionQuery } from '@/modules/template/store'
import type { TemplateDefinition } from '@/modules/template/domain/definition-schema'
import type { ResourceState } from '@/modules/template/store'
import { useCallback, useMemo } from 'react'
import { templateAssetUrl } from '@/modules/template/domain/asset-url'
import { resolveTemplateReference } from '@/modules/template/domain/binding'
import {
  asTemplateError,
  TemplateResolutionError,
} from '@/modules/template/domain/definition-schema'

const noImages = new Map<string, string>()

async function loadImages(assets: TemplateDefinition['assets']) {
  const urls = new Map<string, string>()

  await Promise.all(
    assets.map(async (asset) => {
      const image = new Image()

      image.src = templateAssetUrl(asset.sha256)

      try {
        await image.decode()
        urls.set(asset.id, image.src)
      } catch {
        if (asset.required)
          throw new TemplateResolutionError(
            'LOAD_FAILED',
            '模板必需图片加载失败，请重试',
          )
      }
    }),
  )

  return urls
}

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
  const images =
    !suppliedAssetUrls && readyDefinition?.assets.length
      ? readyDefinition
      : null

  const {
    data: loaded,
    error: assetError,
    refetch: retryAssets,
  } = useQuery(
    {
      queryKey: ['template-images', images?.templateId, images?.version],
      queryFn: images ? () => loadImages(images.assets) : skipToken,
      networkMode: 'always',
      staleTime: Infinity,
    },
    workspaceQueryClient,
  )

  const assetUrls = suppliedAssetUrls ?? (images ? loaded : noImages)

  const resource = useMemo<ResourceState<TemplateDefinition>>(() => {
    if (!enabled) return { status: 'idle' }
    if (request.error || error)
      return { status: 'error', error: request.error ?? asTemplateError(error) }
    if (assetError)
      return { status: 'error', error: asTemplateError(assetError) }
    if (!readyDefinition || !assetUrls) return { status: 'loading' }

    return { status: 'ready', data: readyDefinition }
  }, [enabled, request.error, error, readyDefinition, assetUrls, assetError])

  const retry = useCallback(async () => {
    if (images) await retryAssets()
    else await refetch()
  }, [images, retryAssets, refetch])

  return {
    resource,
    assetUrls: assetUrls ?? noImages,
    retry: request.ref || readyDefinition ? retry : undefined,
  }
}
