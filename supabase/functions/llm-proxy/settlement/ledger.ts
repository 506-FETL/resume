import type {
  ReservationResult,
  LedgerResult,
  StreamUsage,
} from '../protocol/types.ts'
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.103.0'
import type { RequestContext } from '../../shared/http/request-context.ts'
import { readSqlState } from '../protocol/values.ts'

export function quotaHeaders(reservation: ReservationResult) {
  const headers = new Headers()

  if (typeof reservation.remaining === 'number')
    headers.set('X-AI-Quota-Remaining', String(reservation.remaining))
  if (typeof reservation.daily_limit === 'number')
    headers.set('X-AI-Quota-Daily-Limit', String(reservation.daily_limit))
  if (typeof reservation.reset_at === 'string')
    headers.set('X-AI-Quota-Reset-At', reservation.reset_at)

  headers.set('X-AI-Quota-Unlimited', String(Boolean(reservation.unlimited)))

  return headers
}

export function createQuotaLedger(
  admin: SupabaseClient,
  context: RequestContext,
) {
  const logFinalizationFailure = (sqlState?: string) => {
    context.log({
      level: 'error',
      event: 'quota_finalization_failed',
      operation: 'quota_finalization',
      status: 500,
      errorCode: 'quota_finalization_failed',
      sqlState,
    })
  }

  let userId: string | null = null

  const release = async (failureCode: string) => {
    if (!userId) return false

    const { data, error } = await admin.rpc('release_ai_credit_request', {
      p_request_id: context.requestId,
      p_user_id: userId,
      p_failure_code: failureCode,
    })

    const ok = !error && Boolean((data as LedgerResult | null)?.ok)

    if (!ok) logFinalizationFailure(readSqlState(error))

    return ok
  }

  const settle = async (params: {
    deliveryState: 'completed' | 'partial'
    usage: StreamUsage | null
    finishReason: string | null
    upstreamRequestId: string | null
    failureCode?: string
  }) => {
    if (!userId) return false

    const input = {
      p_request_id: context.requestId,
      p_user_id: userId,
      p_delivery_state: params.deliveryState,
      p_prompt_tokens: params.usage?.promptTokens ?? null,
      p_completion_tokens: params.usage?.completionTokens ?? null,
      p_total_tokens: params.usage?.totalTokens ?? null,
      p_finish_reason: params.finishReason,
      p_upstream_request_id: params.upstreamRequestId,
      p_failure_code: params.failureCode ?? null,
    }

    // 首次结算未落库会被超时任务退回预扣，用同一请求号补记一次。
    let result = await admin.rpc('settle_ai_credit_request', input)

    if (result.error)
      result = await admin.rpc('settle_ai_credit_request', input)

    const ok =
      !result.error && Boolean((result.data as LedgerResult | null)?.ok)

    if (!ok) logFinalizationFailure(readSqlState(result.error))

    return ok
  }

  return {
    release,
    settle,
    set userId(value: string | null) {
      userId = value
    },
  }
}
