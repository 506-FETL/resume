import { type Config, readStartRequest } from './request.js'
import { renewSession } from './session.js'

export async function workspaceStart(
  request: Request,
  config: Config,
  send: typeof fetch = fetch,
) {
  const input = await readStartRequest(request, config)

  if (input instanceof Response) return input

  return renewSession(
    input.refreshToken,
    input.base,
    input.key,
    input.preview,
    request.signal,
    send,
  )
}
