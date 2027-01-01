export function workspaceInsightsKey(owner: string) {
  return ['workspace-insights', owner] as const
}

export async function notifyWorkspaceChanges(owner: string) {
  const { refreshQueries } = await import('@/lib/data/query-client')

  return refreshQueries({ queryKey: workspaceInsightsKey(owner) })
}
