import { uuid } from './request.js'
import { fail, noStore, sessionResponse } from './response.js'

export async function renewSession(
  refreshToken: string,
  base: URL,
  key: string,
  preview: boolean,
  signal: AbortSignal,
  send: typeof fetch,
) {
  const start = performance.now()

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
        body: JSON.stringify({ refresh_token: refreshToken }),
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]),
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

    return sessionResponse(
      session,
      owner,
      send,
      base,
      key,
      preview,
      signal,
      'auth;dur=' + Math.round(performance.now() - start),
    )
  } catch {
    return fail(503)
  }
}
