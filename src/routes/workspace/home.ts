import { normalizePath, paths } from '../policy'

export function isWorkspaceHome(pathname: string) {
  return normalizePath(pathname) === paths.home
}
