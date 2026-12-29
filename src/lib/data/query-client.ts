import { QueryClient, type QueryClientConfig } from '@tanstack/react-query'

export function createWorkspaceQueryClient(
  overrides?: QueryClientConfig,
): QueryClient {
  return new QueryClient({
    ...overrides,
    defaultOptions: {
      queries: {
        retry: false,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        ...overrides?.defaultOptions?.queries,
      },
      mutations: {
        retry: false,
        ...overrides?.defaultOptions?.mutations,
      },
    },
  })
}

export const workspaceQueryClient = createWorkspaceQueryClient()
