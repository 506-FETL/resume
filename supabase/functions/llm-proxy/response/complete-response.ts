import type { DeliveryContext } from '../protocol/types.ts'
import { inspectSseEvent } from './events.ts'
import { scheduleBackground } from '../../shared/http/background.ts'

export async function createCompleteResponse({
  upstream,
  context,
  reservationHeaders,
  ledger,
  cleanupUpstream,
}: DeliveryContext & { upstream: Response }): Promise<Response> {
  const { release, settle } = ledger

  let payload: unknown

  try {
    payload = await upstream.json()
  } catch {
    await release('upstream_invalid_response')

    return context.json(
      { error: 'upstream_unavailable' },
      502,
      reservationHeaders,
    )
  } finally {
    cleanupUpstream()
  }

  const event = inspectSseEvent(`data: ${JSON.stringify(payload)}\n\n`)

  if (!event.meaningful) {
    await release('upstream_empty_response')

    return context.json(
      { error: 'upstream_unavailable' },
      502,
      reservationHeaders,
    )
  }

  scheduleBackground(
    settle({
      deliveryState: 'completed',
      usage: event.usage,
      finishReason: event.finishReason,
      upstreamRequestId: event.upstreamRequestId,
    }),
    'quota_finalization_failed',
  )

  return context.json(payload, 200, reservationHeaders)
}
