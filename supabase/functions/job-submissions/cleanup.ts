import { hasValidMaintenanceToken } from '../shared/auth/maintenance-auth.ts'
import { UUID } from './constants.ts'

export async function readCleanupOwner(request: Request, token: string) {
  if (token.length < 32 || !hasValidMaintenanceToken(request, token))
    return null

  const body = await request.json().catch(() => null)

  return body &&
    typeof body.owner === 'string' &&
    UUID.test(body.owner) &&
    Object.keys(body).length === 1
    ? (body.owner as string)
    : null
}

export async function cleanupDeletedSubmissionFiles(
  owner: string,
  readQueue: () => Promise<unknown>,
  remove: (paths: string[]) => Promise<{ error: unknown }>,
) {
  try {
    const paths = await readQueue()

    if (
      !Array.isArray(paths) ||
      paths.some(
        (path) => typeof path !== 'string' || !path.startsWith(owner + '/'),
      )
    )
      return false

    if (!paths.length) return true

    const { error } = await remove(paths)

    return !error
  } catch {
    return false
  }
}
