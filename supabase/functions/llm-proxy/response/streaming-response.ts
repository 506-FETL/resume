import type { DeliveryContext, StreamUsage } from '../protocol/types.ts'
import { streamFailureDeliveryState } from '../core.ts'
import { OPERATION } from '../protocol/constants.ts'
import { deliveryState, nextEventBoundary, inspectSseEvent } from './events.ts'
import { scheduleBackground } from '../../shared/http/background.ts'

export function createStreamingResponse({
  body,
  signal,
  context,
  reservationHeaders,
  ledger,
}: DeliveryContext & {
  body: ReadableStream<Uint8Array>
  signal: AbortSignal
}): Response {
  const { release, settle } = ledger
  const reader = body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const encoder = new TextEncoder()
  let buffer = ''
  let deliveryStarted = false
  let hasAnswer = false
  let ledgerFinalized = false
  let upstreamRequestId: string | null = null
  let finishReason: string | null = null
  let usage: StreamUsage | null = null
  let clientCancelled = false

  // 运行时的 fetch abort 不保证已返回的 body 停止，必须直接取消正在读取的流。
  const cancelReader = () => {
    reader.cancel(signal.reason).catch(() => undefined)
  }

  signal.addEventListener('abort', cancelReader, {
    once: true,
  })

  if (signal.aborted) cancelReader()

  const failureCode = () =>
    signal.reason?.name === 'TimeoutError'
      ? 'upstream_timeout'
      : signal.aborted
        ? 'client_cancelled'
        : 'upstream_stream_failed'

  const finishLedger = async (
    deliveryState: 'completed' | 'partial' | 'none',
    failureCode?: string,
  ) => {
    if (ledgerFinalized) return

    ledgerFinalized = true
    signal.removeEventListener('abort', cancelReader)

    if (deliveryState === 'none') {
      await release(failureCode ?? 'upstream_stream_failed')

      return
    }

    await settle({
      deliveryState,
      usage,
      finishReason,
      upstreamRequestId,
      failureCode,
    })
  }

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const failStream = async (code: string) => {
        if (!signal.aborted) cancelReader()

        const finalState = streamFailureDeliveryState(deliveryStarted)

        await finishLedger(finalState, code)

        context.log({
          level: 'error',
          event: 'stream_failed',
          operation: OPERATION,
          status: 502,
          errorCode: code,
        })

        if (!clientCancelled) {
          const message =
            code === 'upstream_timeout'
              ? 'AI 处理超时，结果未完成，请重试'
              : 'AI 输出中断，结果未完成，请重试'

          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ error: { message, code } })}\n\n`,
            ),
          )

          controller.close()
        }
      }

      try {
        while (true) {
          const result = await reader.read()

          if (clientCancelled) return

          if (result.done) {
            buffer += decoder.decode()

            if (!ledgerFinalized) await failStream(failureCode())

            return
          }

          buffer += decoder.decode(result.value, { stream: true })

          let boundary = nextEventBoundary(buffer)

          while (boundary) {
            const end = boundary.index + boundary.length
            const rawEvent = buffer.slice(0, end)

            buffer = buffer.slice(end)

            const inspected = inspectSseEvent(rawEvent)

            upstreamRequestId = inspected.upstreamRequestId ?? upstreamRequestId
            finishReason = inspected.finishReason ?? finishReason
            usage = inspected.usage ?? usage

            if (signal.aborted) {
              if (!clientCancelled) await failStream(failureCode())

              return
            }

            if (inspected.done) {
              if (!hasAnswer || !finishReason) {
                await failStream(
                  deliveryStarted
                    ? 'upstream_stream_failed'
                    : 'upstream_empty_response',
                )

                return
              }

              controller.enqueue(encoder.encode(rawEvent))
              controller.close()

              scheduleBackground(
                finishLedger(deliveryState(finishReason)),
                'quota_finalization_failed',
              )

              await reader.cancel()

              return
            }

            controller.enqueue(encoder.encode(rawEvent))
            hasAnswer ||= inspected.hasAnswer
            deliveryStarted ||= hasAnswer || inspected.hasReasoning
            boundary = nextEventBoundary(buffer)
          }
        }
      } catch {
        if (!ledgerFinalized && !clientCancelled)
          await failStream(failureCode())
      }
    },
    async cancel() {
      clientCancelled = true
      await reader.cancel().catch(() => undefined)

      if (!ledgerFinalized) {
        const finalState = streamFailureDeliveryState(deliveryStarted)

        await finishLedger(finalState, 'client_cancelled')
      }
    },
  })

  const headers = context.responseHeaders(reservationHeaders)

  headers.set('Content-Type', 'text/event-stream')
  headers.set('Cache-Control', 'no-cache, no-transform')
  headers.set('Connection', 'keep-alive')

  return new Response(stream, { status: 200, headers })
}
