import { lookup } from './cards.js'
import { type Config, readStartRequest } from './request.js'
import { fail, noStore } from './response.js'
import { renewSession } from './session.js'

export async function workspaceStart(
  request: Request,
  config: Config,
  send: typeof fetch = fetch,
) {
  const input = await readStartRequest(request, config)

  if (input instanceof Response) return input

  const { base, key, preview } = input
  const start = performance.now()

  const timing = (phase: string) =>
    phase + ';dur=' + Math.round(performance.now() - start)

  if (input.kind === 'renew')
    return renewSession(
      input.refreshToken,
      base,
      key,
      preview,
      request.signal,
      send,
      timing,
    )

  // owner 只是额外过滤条件。视图依照用户令牌和 RLS 限制可读行。
  const cards = await lookup(
    send,
    base,
    key,
    input.owner,
    input.bearer,
    preview,
    request.signal,
  )

  return cards
    ? Response.json(cards, {
        headers: { ...noStore, 'Server-Timing': timing('cards') },
      })
    : fail(502)
}
