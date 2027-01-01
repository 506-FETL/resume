import { WORKSPACE_PATH } from '@/lib/workspace-path'
import { sanitizeAppRedirect } from '@/modules/identity/application/auth/redirect'

const ASSISTANT_RETURN_TO_STORAGE_KEY = 'gresume:assistant:return-to'

export interface InternalLocationLike {
  pathname: string
  search?: string
  hash?: string
}

export function serializeInternalLocation(
  location: InternalLocationLike,
): string {
  return `${location.pathname}${location.search ?? ''}${location.hash ?? ''}`
}

function returnPath(value: unknown) {
  const path = sanitizeAppRedirect(value, '')

  return path.startsWith('/assistant') ? '' : path
}

export function rememberAssistantReturnPath(path: string): void {
  const target = returnPath(path)

  if (!target) return

  try {
    sessionStorage.setItem(ASSISTANT_RETURN_TO_STORAGE_KEY, target)
  } catch {
    // Storage may be unavailable in private or restricted browser contexts.
  }
}

export function forgetAssistantReturnPath(): void {
  try {
    sessionStorage.removeItem(ASSISTANT_RETURN_TO_STORAGE_KEY)
  } catch {
    // Storage may be unavailable in private or restricted browser contexts.
  }
}

export function resolveAssistantReturnPath(
  routeStateFrom: unknown,
  allowStoredFallback = false,
): string {
  const target = returnPath(routeStateFrom)

  if (target || !allowStoredFallback) return target || WORKSPACE_PATH

  try {
    return (
      returnPath(sessionStorage.getItem(ASSISTANT_RETURN_TO_STORAGE_KEY)) ||
      WORKSPACE_PATH
    )
  } catch {
    return WORKSPACE_PATH
  }
}
