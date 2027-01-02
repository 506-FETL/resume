import { ConnectionError, resolveConnection } from '../shared/ai-connection.ts'
import { changeConnection } from './connections.ts'
import { UPSTREAM_TIMEOUT_MS } from '../shared/model-contract.ts'
import { FileInputError, MAX_IMAGE_DATA_BYTES } from './files/file-request.ts'
import { prepareFileMessages } from './files/file-input.ts'
import { createRequestContext } from '../shared/http/request-context.ts'
import {
  FUNCTION_NAME,
  OPERATION,
  MAX_BODY_BYTES,
} from './protocol/constants.ts'
import { corsPreflightResponse } from '../shared/http/cors.ts'
import { createAdminClient } from './client.ts'
import { createQuotaLedger, quotaHeaders } from './settlement/ledger.ts'
import type { ReservationResult } from './protocol/types.ts'
import {
  authenticateSupabaseUser,
  SupabaseAuthenticationError,
} from '../shared/auth/supabase-auth.ts'
import { validateRequest, buildUpstreamBody } from './protocol/request.ts'
import { computeCost } from './settlement/pricing.ts'
import { readSqlState } from './protocol/values.ts'
import { classifyUpstreamFailure } from './core.ts'
import { createCompleteResponse } from './response/complete-response.ts'
import { createStreamingResponse } from './response/streaming-response.ts'

export async function handleLLMRequest(request: Request) {
  const context = createRequestContext(request, FUNCTION_NAME)

  if (request.method === 'OPTIONS') {
    const response = corsPreflightResponse()

    response.headers.set('X-Request-Id', context.requestId)

    return response
  }
  if (request.method !== 'POST')
    return context.json({ error: 'not_found' }, 404)

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

  if (!supabaseUrl || !serviceRoleKey) {
    context.log({
      level: 'error',
      event: 'request_failed',
      operation: OPERATION,
      status: 500,
      errorCode: 'service_not_configured',
    })

    return context.json({ error: 'service_not_configured' }, 500)
  }

  const admin = createAdminClient(supabaseUrl, serviceRoleKey)

  const ledger = createQuotaLedger(admin, context)
  const { release } = ledger
  let userId: string | null = null
  let reservation: ReservationResult = {}

  try {
    const identity = await authenticateSupabaseUser({
      request,
      client: admin,
      supabaseUrl,
    })

    userId = identity.userId

    if (!userId) throw new SupabaseAuthenticationError()

    if (new URL(request.url).pathname.endsWith('/connections'))
      return await changeConnection(admin, userId, request, context)

    const rawBody = await request.text()

    const bytes = new TextEncoder().encode(rawBody).byteLength

    if (bytes > MAX_BODY_BYTES + MAX_IMAGE_DATA_BYTES)
      return context.json({ error: 'payload_too_large' }, 413)

    let value: unknown

    try {
      value = JSON.parse(rawBody)
    } catch {
      return context.json({ error: 'invalid_request' }, 400)
    }

    const validated = validateRequest(value)

    if (!validated.ok) return context.json({ error: validated.code }, 400)

    if (bytes - validated.imageBytes > MAX_BODY_BYTES)
      return context.json({ error: 'payload_too_large' }, 413)

    const { personal, apiKey, profile } = await resolveConnection(
      admin,
      userId,
      request,
    )

    if (validated.files && !profile.deepseek)
      return context.json(
        {
          error: 'unsupported_file_protocol',
          message: '当前服务不支持原件，请改用文本。',
        },
        400,
      )

    let reservationHeaders = new Headers()

    if (!personal) {
      ledger.userId = userId

      const { cost, action } = computeCost(validated.messages)

      const reserveResult = await admin.rpc('reserve_ai_credits', {
        p_user_id: userId,
        p_request_id: context.requestId,
        p_weight: cost,
        p_action: action,
      })

      if (reserveResult.error) {
        const sqlState = readSqlState(reserveResult.error)

        context.log({
          level: 'error',
          event: 'quota_reservation_failed',
          operation: OPERATION,
          status: 503,
          errorCode: 'quota_reservation_failed',
          sqlState,
          authMode: identity.authMode,
        })

        return context.json({ error: 'quota_reservation_failed' }, 503)
      }

      reservation = (reserveResult.data ?? {}) as ReservationResult

      reservationHeaders = quotaHeaders(reservation)

      if (!reservation.ok) {
        const errorCode = reservation.error ?? 'quota_reservation_failed'
        const status = errorCode === 'quota_exceeded' ? 403 : 409

        return context.json(
          {
            error: errorCode,
            remaining: reservation.remaining ?? 0,
            daily_limit: reservation.daily_limit ?? 0,
            reset_at: reservation.reset_at ?? null,
          },
          status,
          reservationHeaders,
        )
      }
    }

    let messages = validated.messages

    if (validated.files) {
      const signal = AbortSignal.any([
        request.signal,
        AbortSignal.timeout(135_000),
      ])

      try {
        messages = await prepareFileMessages({
          admin,
          owner: userId,
          files: validated.files,
          apiKey,
          uploadUrl: profile.files,
          personal,
          messages,
          lastUser: validated.lastUser,
          signal,
        })

        signal.throwIfAborted()
      } catch (error) {
        const failure =
          error instanceof FileInputError
            ? error
            : new FileInputError(
                'file_prepare_failed',
                signal.aborted
                  ? '本次文件读取已中断，请重试。'
                  : '准备文件时遇到问题，请稍后重试。',
                503,
              )

        await release(failure.code)

        if (failure.status >= 500)
          context.log({
            level: 'error',
            event: 'file_prepare_failed',
            operation: OPERATION,
            status: failure.status,
            errorCode: failure.code,
          })

        return context.json(
          { error: failure.code, message: failure.message },
          failure.status,
          reservationHeaders,
        )
      }
    }

    const signal = AbortSignal.any([
      request.signal,
      AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    ])

    let upstream: Response

    try {
      upstream = await fetch(profile.completions, {
        redirect: 'error',
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'X-Request-Id': context.requestId,
        },
        body: JSON.stringify(buildUpstreamBody(validated, messages, profile)),
        signal,
      })
    } catch {
      const upstreamTimedOut = signal.reason?.name === 'TimeoutError'

      await release(
        upstreamTimedOut ? 'upstream_timeout' : 'upstream_fetch_failed',
      )

      const errorCode = upstreamTimedOut
        ? 'upstream_timeout'
        : 'upstream_unavailable'

      context.log({
        level: 'error',
        event: 'upstream_failed',
        operation: OPERATION,
        status: 503,
        errorCode,
      })

      return context.json({ error: errorCode }, 503, reservationHeaders)
    }

    if (!upstream.ok) {
      const mapped = classifyUpstreamFailure(upstream.status)

      await release(mapped.failure)

      context.log({
        level:
          upstream.status >= 500 || upstream.status === 402 ? 'error' : 'warn',
        event: 'upstream_failed',
        operation: OPERATION,
        status: mapped.status,
        errorCode: mapped.code,
        upstreamStatus: upstream.status,
        authMode: identity.authMode,
      })

      await upstream.body?.cancel()

      return context.json(
        {
          error: mapped.code,
          ...(validated.files && mapped.status === 400
            ? {
                message:
                  'DeepSeek 未能处理这次文件问答。请减少同时引用的文件或缩小页面范围后重试。',
              }
            : {}),
        },
        mapped.status,
        reservationHeaders,
      )
    }

    if (!upstream.body) {
      await release('upstream_empty_body')

      context.log({
        level: 'error',
        event: 'upstream_failed',
        operation: OPERATION,
        status: 503,
        errorCode: 'upstream_empty_body',
      })

      return context.json(
        { error: 'upstream_unavailable' },
        503,
        reservationHeaders,
      )
    }

    const delivery = { context, reservationHeaders, ledger }

    if (!validated.stream)
      return await createCompleteResponse({ ...delivery, upstream })

    return createStreamingResponse({ ...delivery, body: upstream.body, signal })
  } catch (error) {
    if (error instanceof ConnectionError)
      return context.json(
        { error: 'connection_error', message: error.message },
        error.status,
      )
    if (error instanceof SupabaseAuthenticationError) {
      context.log({
        level: 'warn',
        event: 'request_rejected',
        operation: OPERATION,
        status: 401,
        errorCode: 'auth_invalid',
      })

      return context.json({ error: 'auth_invalid' }, 401)
    }

    if (reservation.ok) await release('unexpected')

    const sqlState = readSqlState(error)

    context.log({
      level: 'error',
      event: 'request_failed',
      operation: OPERATION,
      status: 500,
      errorCode: 'unexpected',
      sqlState,
    })

    return context.json({ error: 'unexpected' }, 500, quotaHeaders(reservation))
  }
}
