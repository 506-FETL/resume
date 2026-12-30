import { useQuery, skipToken } from '@tanstack/react-query'
import { useInView } from 'motion/react'
import { useRef } from 'react'
import { workspaceQueryClient } from '@/lib/data/query-client'
import { CATALOG_TTL_MS } from '@/modules/template/contracts/catalog-keys'

export function useTemplateName(id?: string) {
  const ref = useRef<HTMLDivElement>(null)
  const visible = useInView(ref, { once: true })

  const { data, error, isPending, refetch } = useQuery(
    {
      queryKey: ['template-name', id],
      queryFn: id
        ? async () => {
            const { resumeTemplateSource } =
              await import('@/modules/template/adapters/source')

            return resumeTemplateSource.getTemplateName(id)
          }
        : skipToken,
      enabled: visible && !!id,
      staleTime: CATALOG_TTL_MS,
      networkMode: 'always',
    },
    workspaceQueryClient,
  )

  return { ref, name: data ?? id, error, loading: !!id && isPending, refetch }
}
