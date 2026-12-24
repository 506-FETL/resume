import { lookup } from './cards.js'

export const noStore = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
}

export function fail(status: number) {
  return new Response(null, { status, headers: noStore })
}

export function sessionResponse(
  session: { access_token: string },
  owner: string,
  send: typeof fetch,
  base: URL,
  key: string,
  preview: boolean,
  signal: AbortSignal,
  timing: string,
) {
  // 先让 SDK 保存已轮换的令牌并释放跨标签锁。慢列表不能拖住登录。
  const encoder = new TextEncoder()

  const stream = new ReadableStream({
    async start(controller) {
      controller.enqueue(encoder.encode(JSON.stringify(session) + '\n'))

      const cards = await lookup(
        send,
        base,
        key,
        owner,
        'Bearer ' + session.access_token,
        preview,
        signal,
      )

      controller.enqueue(encoder.encode(JSON.stringify(cards) + '\n'))
      controller.close()
    },
  })

  return new Response(stream, {
    headers: {
      ...noStore,
      'Content-Type': 'application/x-ndjson',
      'Server-Timing': timing,
    },
  })
}
