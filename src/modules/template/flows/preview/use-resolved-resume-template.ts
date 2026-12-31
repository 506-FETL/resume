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

async function loadImages(assets: TemplateDefinition['assets']) {
  const loaded = await Promise.all(
    assets.map(async (asset) => {
      const image = new Image()

      image.src = templateAssetUrl(asset.sha256)

      try {
        await image.decode()

        return asset
      } catch {
        if (asset.required)
          throw new TemplateResolutionError(
            'LOAD_FAILED',
            '模板必需图片加载失败，请重试',
          )

        return null
      }
    }),
  )

  return loaded.filter((asset) => asset !== null)
}

export function useResolvedResumeTemplate({
  binding,
  definition,
  enabled = true,
}: {
  binding?: unknown
  definition?: TemplateDefinition | null
  enabled?: boolean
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

  // 预览、测量和打印共用同一发布版本的解码结果。
  const images = readyDefinition?.assets.length ? readyDefinition : null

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

  const resource = useMemo<ResourceState<TemplateDefinition>>(() => {
    if (!enabled) return { status: 'idle' }
    if (request.error || error)
      return { status: 'error', error: request.error ?? asTemplateError(error) }
    if (assetError)
      return { status: 'error', error: asTemplateError(assetError) }
    if (!readyDefinition || (images && !loaded)) return { status: 'loading' }

    // 只在可选图片失败时裁剪本次渲染的素材，保留缓存中的完整定义。
    if (loaded && loaded.length !== readyDefinition.assets.length)
      return { status: 'ready', data: { ...readyDefinition, assets: loaded } }

    return { status: 'ready', data: readyDefinition }
  }, [
    enabled,
    request.error,
    error,
    readyDefinition,
    images,
    loaded,
    assetError,
  ])

  const retry = useCallback(async () => {
    if (images) await retryAssets()
    else await refetch()
  }, [images, retryAssets, refetch])

  return {
    resource,
    retry: request.ref || readyDefinition ? retry : undefined,
  }
}
