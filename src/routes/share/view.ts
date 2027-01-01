import { backgroundFailure } from '@/lib/diagnostics'
import { requestSharedResume } from '@/modules/share/adapters/view-service'
import type { WorkspaceRoute } from '../policy'

let opening:
  | { token: string; controller: AbortController; response: Promise<Response> }
  | undefined

function clearOpening() {
  const request = opening

  opening = undefined
  window.removeEventListener('pagehide', cancelOpening)
  window.removeEventListener('popstate', cancelOpening)

  return request
}

function cancelOpening() {
  clearOpening()?.controller.abort()
}

// 首次 POST 会计入访问。只在直达阅读页时发起，挂载后立即把请求交给页面。
export function prepareShareView({ path, authCallback }: WorkspaceRoute) {
  if (authCallback || opening) return

  const token = /^\/share\/view\/([\w-]{1,128})$/.exec(path)?.[1]

  if (!token) return

  const controller = new AbortController()

  const response = requestSharedResume(token, undefined, {
    signal: controller.signal,
  })

  // 失败可能早于页面挂载。保留原 Promise，让页面呈现错误和重试入口。
  response.catch(backgroundFailure.request)
  opening = { token, controller, response }
  window.addEventListener('pagehide', cancelOpening)
  window.addEventListener('popstate', cancelOpening)
}

export function takeShareOpening(token: string) {
  if (!opening) return
  if (opening.token === token) return clearOpening()

  cancelOpening()
}
