import type { DeliveryContext, InspectedEvent } from '../protocol/types.ts'
import { deliveryState, inspectPayload } from './events.ts'
import { scheduleBackground } from '../../shared/http/background.ts'

export async function createCompleteResponse({
  upstream,
  context,
  reservationHeaders,
  ledger,
}: DeliveryContext & { upstream: Response }): Promise<Response> {
  const { release, settle } = ledger

  let payload: unknown
  let event: InspectedEvent

  try {
    payload = await upstream.json()
    event = inspectPayload(payload)
  } catch {
    await release('upstream_invalid_response')

    return context.json(
      { error: 'upstream_unavailable' },
      502,
      reservationHeaders,
    )
  }

  if (!event.hasAnswer || !event.finishReason) {
    await release(
      event.hasAnswer ? 'upstream_invalid_response' : 'upstream_empty_response',
    )

    return context.json(
      { error: 'upstream_unavailable' },
      502,
      reservationHeaders,
    )
  }

  scheduleBackground(
    settle({
      deliveryState: deliveryState(event.finishReason),
      usage: event.usage,
      finishReason: event.finishReason,
      upstreamRequestId: event.upstreamRequestId,
    }),
    'quota_finalization_failed',
  )

  return context.json(payload, 200, reservationHeaders)
}
