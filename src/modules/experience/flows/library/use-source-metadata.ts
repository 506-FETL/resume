import { metadataQuery } from '@/modules/experience/store/metadata'
import { useQueries } from '@tanstack/react-query'
import useUserStore from '@/modules/identity/store'
import type { SourceMetadataState } from '@/modules/experience/store/types'
import { metadataKey } from '@/modules/experience/store/pages'
import { refreshQueries } from '@/lib/data/query-client'

export function useSourceMetadata(sourceIds: string[]) {
  const owner = useUserStore((state) => state.currentUser?.id ?? null)
  const ids = [...new Set(sourceIds)]

  const results = useQueries({
    queries: ids.map((id) => metadataQuery(owner, id)),
  })

  const metadata: Record<string, SourceMetadataState> = {}

  results.forEach(({ data, error }, index) => {
    metadata[ids[index]] = error
      ? { status: 'error', error: error.message }
      : data === undefined
        ? { status: 'loading' }
        : data === null
          ? { status: 'missing' }
          : { status: 'ready', source: data }
  })

  return metadata
}

export function retrySourceMetadata(id: string) {
  const ownerId = useUserStore.getState().currentUser?.id ?? null

  refreshQueries({ queryKey: metadataKey(ownerId, id) })
}
