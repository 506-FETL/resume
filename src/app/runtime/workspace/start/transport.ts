import { backgroundFailure } from '@/lib/diagnostics'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import { WORKSPACE_PATH } from '@/lib/workspace-path'
import { asList, messages } from './stream'
import { matchesCards } from './query'

interface OpeningPorts {
  readAccount: () => {
    authStatus: string
    currentUser?: { id: string } | null
    accountRevision: number
  }
  subscribeResumeReadChanges: (listener: (id?: string) => void) => () => void
}

const endpoint = '/api/workspace-start'

// 仅接管直达工作台的第一组请求。让 SDK 继续独占续期、持久化、重试与跨标签通知。
export function createOpeningTransport(
  { readAccount, subscribeResumeReadChanges }: OpeningPorts,
  direct: typeof fetch,
  base: string,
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
    if (!isOfflineResumeId(id)) close()
  })

  function start(body: string) {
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
              .catch(backgroundFailure.request),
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
    const state = readAccount()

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

    const queued = pending
    const owner = state.currentUser?.id

    close()

    if (
      !queued ||
      !owner ||
      queued.owner !== owner ||
      state.accountRevision !== 1 ||
      !matchesCards(new URL(url).searchParams, owner) ||
      !new Headers(init.headers).get('authorization')
    )
      return direct(input, init)

    const result = await queued.cards

    if (readAccount().accountRevision !== state.accountRevision)
      throw new DOMException('账号已切换', 'AbortError')

    return result ?? direct(input, init)
  }
}
