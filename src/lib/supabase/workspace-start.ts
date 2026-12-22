import { WORKSPACE_PATH } from '@/lib/workspace-path'
import { readRecentCards } from '@/lib/recent-resume-storage'
import { subscribeResumeReadChanges } from '@/lib/resume-read-events'
import useUserStore from '@/store/user'
import {
  dashboardFields,
  dashboardPreviewFields,
  dashboardOrder,
} from './dashboard-query'

const endpoint = '/api/workspace-start'

async function* messages(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  try {
    while (true) {
      const chunk = await reader.read()

      if (chunk.done) return

      buffer += decoder.decode(chunk.value, { stream: true })

      let split

      while ((split = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, split)

        buffer = buffer.slice(split + 1)
        yield JSON.parse(line)
      }
    }
  } finally {
    reader.releaseLock()
  }
}

function asList(result: unknown) {
  if (!result || typeof result !== 'object') return

  const { count, data } = result as { count: number; data: unknown[] }

  if (
    !Number.isSafeInteger(count) ||
    count < 0 ||
    !Array.isArray(data) ||
    data.length !== Math.min(count, 2)
  )
    return

  const range = data.length ? '0-' + (data.length - 1) : '*'

  return Response.json(data, {
    status: count > data.length ? 206 : 200,
    headers: { 'content-range': range + '/' + count },
  })
}

// 仅接管直达工作台的第一组请求。让 SDK 继续独占续期、持久化、重试与跨标签通知。
export function createWorkspaceFetch(
  direct: typeof fetch,
  base: string,
  proxyValidSession: boolean,
): typeof fetch {
  const origin = new URL(base).origin
  const refresh = origin + '/auth/v1/token?grant_type=refresh_token'
  const list = origin + '/rest/v1/dashboard_resume_cards?'
  let opening = true

  let pending:
    | { owner: string; cards: Promise<Response | undefined> }
    | undefined

  function close() {
    opening = false
    pending = undefined
    unsubscribe()
  }

  const unsubscribe = subscribeResumeReadChanges((id) => {
    if (!id?.startsWith('local-')) close()
  })

  function start(body: string, authorization?: string) {
    return direct(endpoint, {
      method: 'POST',
      mode: 'same-origin',
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      headers: {
        'content-type': 'application/json',
        'x-workspace-start': '1',
        ...(window.matchMedia('(min-width: 768px)').matches && {
          'x-workspace-preview': '1',
        }),
        ...(authorization ? { authorization } : {}),
      },
      body,
      signal: AbortSignal.timeout(8500),
    })
  }

  async function renew(body: string) {
    opening = false

    try {
      const response = await start(body)

      if (
        !response.ok &&
        response.headers.get('x-workspace-start') === 'auth'
      ) {
        close()

        return response
      }
      if (
        response.ok &&
        response.body &&
        response.headers.get('content-type')?.includes('application/x-ndjson')
      ) {
        const lines = messages(response.body)
        const { value: auth } = await lines.next()

        if (
          auth?.user?.id &&
          auth.access_token &&
          auth.refresh_token &&
          auth.expires_in
        ) {
          pending = {
            owner: auth.user.id,
            cards: lines
              .next()
              .then(({ value }) => asList(value))
              .catch(() => undefined),
          }

          // SDK 会持久化认证响应里的全部字段，列表绝不能混入这个对象。
          return Response.json(auth)
        }
      }
    } catch {
      // SDK 遇到可重试的传输错误会自行直连，不能在这里并发重放刷新令牌。
    }

    close()

    return new Response(null, { status: 503 })
  }

  return async (input, init) => {
    if (!opening && !pending) return direct(input, init)
    if (window.location.pathname.replace(/\/$/, '') !== WORKSPACE_PATH) {
      close()

      return direct(input, init)
    }

    const url = String(input)
    const state = useUserStore.getState()

    if (
      opening &&
      url === refresh &&
      init?.method === 'POST' &&
      typeof init.body === 'string' &&
      state.authStatus === 'unknown'
    )
      return renew(init.body)

    if (init?.method !== 'GET' || !url.startsWith(list))
      return direct(input, init)

    const query = new URL(url).searchParams
    const owner = state.currentUser?.id
    const authorization = new Headers(init.headers).get('authorization')
    const queued = pending

    close()

    if (
      !owner ||
      state.accountRevision !== 1 ||
      query.get('user_id') !== 'eq.' + owner ||
      query.size !== 4 ||
      (query.get('select') !== dashboardFields &&
        query.get('select') !== dashboardPreviewFields) ||
      query.get('order') !== dashboardOrder ||
      query.get('limit') !== '2' ||
      !authorization
    )
      return direct(input, init)

    let result

    try {
      if (queued) {
        if (queued.owner === owner) result = await queued.cards
      } else if (proxyValidSession && !readRecentCards(owner)) {
        const response = await start(JSON.stringify({ owner }), authorization)

        if (response.ok) result = asList(await response.json())
      }
    } catch {
      // 同域列表不可用时沿用原 SDK 的权限、计数和错误处理。
    }

    if (useUserStore.getState().accountRevision !== state.accountRevision)
      throw new DOMException('账号已切换', 'AbortError')

    return result ?? direct(input, init)
  }
}
