import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.103.0'

interface SupabaseAuthIdentity {
  userId: string | null
  authMode: 'anonymous' | 'local_jwks' | 'legacy_auth'
}

export class SupabaseAuthenticationError extends Error {
  readonly code = 'unauthorized'
  readonly status = 401

  constructor() {
    super('unauthorized')
    this.name = 'SupabaseAuthenticationError'
  }
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu

function unauthorized(): never {
  throw new SupabaseAuthenticationError()
}

export async function authenticateSupabaseUser(
  params: { request: Request; client: SupabaseClient } & (
    | { supabaseUrl: string }
    | { requireConfirmed: true }
  ),
): Promise<SupabaseAuthIdentity> {
  const authorization = params.request.headers.get('Authorization')?.trim()

  if (!authorization || !/^Bearer(?:\s|$)/iu.test(authorization)) {
    return { userId: null, authMode: 'anonymous' }
  }

  const jwt = authorization.slice('Bearer'.length).trim()

  const apikey = params.request.headers.get('apikey')?.trim()

  // 未登录时 SDK 会把项目公钥同时放进两个请求头，它不能证明用户身份。
  if (!jwt || jwt === apikey) return { userId: null, authMode: 'anonymous' }

  // 本机容器使用内部网关，令牌签发地址是外部端口。交由同一项目的 Auth 验证。
  // 免费识别还需检查 Auth 中真实的邮箱或手机确认状态。
  if (
    'requireConfirmed' in params ||
    params.supabaseUrl === 'http://kong:8000'
  ) {
    const {
      data: { user },
      error,
    } = await params.client.auth.getUser(jwt)

    if (
      'requireConfirmed' in params &&
      (error ||
        (!user?.email_confirmed_at && !user?.phone_confirmed_at) ||
        user?.is_anonymous)
    )
      return { userId: null, authMode: 'anonymous' }
    if (error || !user || user.is_anonymous) return unauthorized()

    return { userId: user.id, authMode: 'legacy_auth' }
  }

  const result = await params.client.auth.getClaims(jwt).catch(unauthorized)

  if (result.error || !result.data) return unauthorized()

  const { claims, header } = result.data
  const expectedIssuer = `${params.supabaseUrl.replace(/\/$/u, '')}/auth/v1`

  const hasAuthenticatedAudience =
    claims.aud === 'authenticated' ||
    (Array.isArray(claims.aud) && claims.aud.includes('authenticated'))

  if (
    claims.iss !== expectedIssuer ||
    !hasAuthenticatedAudience ||
    !Number.isInteger(claims.exp) ||
    (claims.exp as number) <= Math.floor(Date.now() / 1_000) ||
    typeof claims.sub !== 'string' ||
    !UUID_PATTERN.test(claims.sub) ||
    claims.role !== 'authenticated' ||
    claims.is_anonymous === true ||
    typeof claims.session_id !== 'string' ||
    !UUID_PATTERN.test(claims.session_id)
  ) {
    return unauthorized()
  }

  if (header.alg === 'HS256') {
    return { userId: claims.sub, authMode: 'legacy_auth' }
  }
  if (header.alg === 'ES256' || header.alg === 'RS256') {
    return { userId: claims.sub, authMode: 'local_jwks' }
  }

  return unauthorized()
}
