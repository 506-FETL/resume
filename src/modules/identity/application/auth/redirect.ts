import { resolveLegacyWorkspacePath } from '@/lib/workspace-path'

const origin = 'https://resume.local'

export function sanitizeAppRedirect(value: unknown, fallback = '/resume') {
  if (
    typeof value !== 'string' ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    /[\p{Cc}]/u.test(value)
  )
    return fallback

  try {
    const url = new URL(value, origin)
    const path = decodeURIComponent(url.pathname)

    // 浏览器会归一化点路径。拒绝变成双斜杠的路径和仍有嵌套转义的路径段。
    if (
      url.origin !== origin ||
      path.startsWith('//') ||
      /\\|\p{Cc}|%[\da-f]{2}/iu.test(path) ||
      value.split(/[?#]/, 1)[0].includes('\\')
    )
      return fallback

    return resolveLegacyWorkspacePath(url.pathname + url.search + url.hash)
  } catch {
    return fallback
  }
}
