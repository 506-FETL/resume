import { useQuery } from '@tanstack/react-query'
import { workspaceQueryClient } from '@/lib/data/query-client'
import { catalogEntryQuery } from '@/modules/template/store'

export function useTemplateCatalogEntry(id?: string) {
  const { data, error, refetch } = useQuery(
    catalogEntryQuery(id),
    workspaceQueryClient,
  )

  return {
    item: data === null ? null : data?.item,
    listed: data?.listed,
    error,
    refetch,
  }
}
