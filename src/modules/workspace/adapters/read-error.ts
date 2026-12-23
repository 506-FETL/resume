import { WorkspaceReadError } from '../contracts/read-error'

export function workspaceReadError(
  error: unknown,
  status?: number,
  batch = false,
) {
  const details = error as { code?: unknown; status?: number } | null
  const code = details?.code

  status ??= details?.status

  const cause = { error, status }

  if (code === '42501' || status === 401 || status === 403)
    return new WorkspaceReadError('denied', cause)

  return new WorkspaceReadError(
    batch && code === 'PGRST202' ? 'batch-unavailable' : 'failed',
    cause,
  )
}
