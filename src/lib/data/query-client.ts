import { accountIdentity } from '@/modules/identity/store/account'
import { QueryClient, type QueryFilters } from '@tanstack/react-query'

export const WORKSPACE_STALE_TIME = 30_000

export const workspaceQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      staleTime: WORKSPACE_STALE_TIME,
      gcTime: 5 * 60_000,
    },
    mutations: { retry: false },
  },
})

// 简历库和工作台也在未登录时使用同一个客户端。
workspaceQueryClient.mount()

accountIdentity.subscribe(({ userId }, previous) => {
  if (previous.userId && previous.userId !== userId)
    workspaceQueryClient.clear()
})

// 首次请求还没有 data，单独 invalidateQueries 会复用写入前的在途请求。
export function refreshQueries(filters: QueryFilters) {
  // 取消会改变查询状态，两个步骤须命中相同的查询。
  const matches = new Set(workspaceQueryClient.getQueryCache().findAll(filters))
  const selected: QueryFilters = { predicate: (query) => matches.has(query) }

  workspaceQueryClient.cancelQueries(selected)

  return workspaceQueryClient.invalidateQueries(selected)
}
