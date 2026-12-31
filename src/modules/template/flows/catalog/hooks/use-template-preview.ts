import { useQuery } from '@tanstack/react-query'
import { workspaceQueryClient } from '@/lib/data/query-client'
import type { TemplatePreview } from '@/modules/template/contracts/source'
import { templateAssetUrl } from '@/modules/template/domain/asset-url'

export function useTemplatePreview(
  preview: Pick<TemplatePreview, 'asset'> | undefined,
  enabled: boolean,
) {
  const url = preview && templateAssetUrl(preview.asset.hash)

  const query = useQuery(
    {
      queryKey: ['template-preview', url],
      enabled: enabled && !!url,
      staleTime: Infinity,
      queryFn: async ({ queryKey, client }) => {
        const image = new Image()
        const attempt = client.getQueryState(queryKey)?.errorUpdateCount

        image.src = attempt ? url + '?retry=' + attempt : url!
        await image.decode()

        return image.src
      },
    },
    workspaceQueryClient,
  )

  return {
    status: !url
      ? 'missing'
      : !enabled
        ? 'idle'
        : query.isFetching
          ? 'loading'
          : query.isError
            ? 'error'
            : 'ready',
    url: enabled ? query.data : undefined,
    retry: () => query.refetch(),
  }
}
