import { QueryClientProvider } from '@tanstack/react-query'
import type { PropsWithChildren } from 'react'
import { workspaceQueryClient } from './query-client'

export default function QueryProvider({ children }: PropsWithChildren) {
  return (
    <QueryClientProvider client={workspaceQueryClient}>
      {children}
    </QueryClientProvider>
  )
}
