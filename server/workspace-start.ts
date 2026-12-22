import {
  dashboardFields,
  dashboardPreviewFields,
  dashboardOrder,
} from '../src/lib/supabase/dashboard-query.js'

interface Config {
  VITE_SUPABASE_URL?: string
  VITE_SUPABASE_PUBLISHABLE_KEY?: string
}

const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i

const noStore = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
}

function fail(status: number) {
  return new Response(null, { status, headers: noStore })
}

async function lookup(
  send: typeof fetch,
  base: URL,
  key: string,
  owner: string,
  authorization: string,
  preview: boolean,
  signal: AbortSignal,
) {
  const url = new URL('/rest/v1/dashboard_resume_cards', base)

  url.search = new URLSearchParams({
    select: preview ? dashboardPreviewFields : dashboardFields,
    user_id: 'eq.' + owner,
    order: dashboardOrder,
    limit: '2',
  }).toString()

  try {
    const result = await send(url, {
      headers: { apikey: key, authorization, prefer: 'count=exact' },
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.any([signal, AbortSignal.timeout(3500)]),
    })

    if (!result.ok) return null

    const total = result.headers.get('content-range')?.match(/\/(\d+)$/)?.[1]
    const count = Number(total)
    const data = await result.json()

    if (
      !Number.isSafeInteger(count) ||
      !Array.isArray(data) ||
      data.length !== Math.min(count, 2)
    )
      return null

    return { data, count }
  } catch {
    // 只让列表退回原查询，不能让已轮换的会话一并失败。
    return null
  }
}

export async function workspaceStart(
  request: Request,
  config: Config,
  send: typeof fetch = fetch,
) {
  const headers = request.headers
  const preview = headers.get('x-workspace-preview') === '1'
  const site = headers.get('sec-fetch-site')

  if (request.method !== 'POST') return fail(405)
  if (
    (site && site !== 'same-origin') ||
    headers.get('x-workspace-start') !== '1' ||
    headers.get('content-type')?.split(';')[0] !== 'application/json'
  )
    return fail(403)
  if (Number(headers.get('content-length')) > 4096) return fail(413)

  const key = config.VITE_SUPABASE_PUBLISHABLE_KEY
  const origin = config.VITE_SUPABASE_URL

  if (!key?.startsWith('sb_publishable_') || !origin?.startsWith('https://'))
    return fail(503)

  const base = new URL(origin)
  const raw = await request.text()

  if (raw.length > 4096) return fail(413)

  let body

  try {
    body = JSON.parse(raw)
  } catch {
    return fail(400)
  }

  if (!body || Object.keys(body).length !== 1) return fail(400)

  const bearer = headers.get('authorization')
  const start = performance.now()

  const timing = (phase: string) =>
    phase + ';dur=' + Math.round(performance.now() - start)

  if (typeof body.owner === 'string' && uuid.test(body.owner)) {
    if (!bearer || !/^Bearer [^\s,]+$/.test(bearer)) return fail(401)

    // owner 只是额外过滤条件。视图依照用户令牌和 RLS 限制可读行。
    const cards = await lookup(
      send,
      base,
      key,
      body.owner,
      bearer,
      preview,
      request.signal,
    )

    return cards
      ? Response.json(cards, {
          headers: { ...noStore, 'Server-Timing': timing('cards') },
        })
      : fail(502)
  }

  if (bearer || typeof body.refresh_token !== 'string' || !body.refresh_token)
    return fail(400)

  try {
    const auth = await send(
      new URL('/auth/v1/token?grant_type=refresh_token', base),
      {
        method: 'POST',
        headers: {
          apikey: key,
          'content-type': 'application/json',
          'x-supabase-api-version': '2024-01-01',
        },
        body: JSON.stringify({ refresh_token: body.refresh_token }),
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(4000)]),
      },
    )

    if (auth.status >= 500 || auth.status === 429) return fail(503)

    const session = await auth.json()

    if (!auth.ok) {
      // 网关的 401（例如函数配置不匹配）不能误判为用户的会话已失效。
      if (
        !auth.headers.has('x-supabase-api-version') &&
        !session?.error_code &&
        session?.error !== 'invalid_grant'
      )
        return fail(503)

      return Response.json(session, {
        status: auth.status,
        headers: {
          ...noStore,
          'x-workspace-start': 'auth',
          'x-supabase-api-version':
            auth.headers.get('x-supabase-api-version') ?? '2024-01-01',
        },
      })
    }

    const owner = session?.user?.id

    if (
      !uuid.test(owner) ||
      !session.access_token ||
      !session.refresh_token ||
      !session.expires_in
    )
      return fail(502)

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
          request.signal,
        )

        controller.enqueue(encoder.encode(JSON.stringify(cards) + '\n'))
        controller.close()
      },
    })

    return new Response(stream, {
      headers: {
        ...noStore,
        'Content-Type': 'application/x-ndjson',
        'Server-Timing': timing('auth'),
      },
    })
  } catch {
    return fail(503)
  }
}
