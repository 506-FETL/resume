import type { InspectedEvent } from '../protocol/types.ts'
import { isRecord } from '../protocol/values.ts'

export function inspectSseEvent(rawEvent: string): InspectedEvent {
  if (/^event:\s*error\s*$/m.test(rawEvent)) throw new Error('upstream_error')

  const data = rawEvent
    .replaceAll('\r\n', '\n')
    .split('\n')
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice('data:'.length).trimStart())
    .join('\n')
    .trim()

  if (!data || data === '[DONE]')
    return { ...emptyEvent, done: data === '[DONE]' }

  return inspectPayload(JSON.parse(data))
}

export function deliveryState(reason: string) {
  return reason === 'stop' ||
    reason === 'tool_calls' ||
    reason === 'function_call'
    ? 'completed'
    : 'partial'
}

const emptyEvent: InspectedEvent = {
  done: false,
  hasAnswer: false,
  hasReasoning: false,
  upstreamRequestId: null,
  finishReason: null,
  usage: null,
}

export function inspectPayload(payload: unknown): InspectedEvent {
  if (
    !isRecord(payload) ||
    payload.error ||
    (!Array.isArray(payload.choices) && !isRecord(payload.usage))
  )
    throw new Error('upstream_invalid_response')

  const choices = Array.isArray(payload.choices) ? payload.choices : []
  let hasAnswer = false
  let hasReasoning = false
  let finishReason: string | null = null

  for (const rawChoice of choices) {
    if (!isRecord(rawChoice)) continue
    if (typeof rawChoice.finish_reason === 'string')
      finishReason = rawChoice.finish_reason

    const contentEnvelope = isRecord(rawChoice.delta)
      ? rawChoice.delta
      : isRecord(rawChoice.message)
        ? rawChoice.message
        : null

    if (!contentEnvelope) continue

    hasAnswer ||=
      (typeof contentEnvelope.content === 'string' &&
        contentEnvelope.content.trim().length > 0) ||
      (Array.isArray(contentEnvelope.tool_calls) &&
        contentEnvelope.tool_calls.length > 0)
    hasReasoning ||=
      typeof contentEnvelope.reasoning_content === 'string' &&
      contentEnvelope.reasoning_content.trim().length > 0
  }

  const rawUsage = isRecord(payload.usage) ? payload.usage : null

  const usage = rawUsage
    ? {
        promptTokens: Number.isInteger(rawUsage.prompt_tokens)
          ? (rawUsage.prompt_tokens as number)
          : null,
        completionTokens: Number.isInteger(rawUsage.completion_tokens)
          ? (rawUsage.completion_tokens as number)
          : null,
        totalTokens: Number.isInteger(rawUsage.total_tokens)
          ? (rawUsage.total_tokens as number)
          : null,
      }
    : null

  return {
    done: false,
    hasAnswer,
    hasReasoning,
    upstreamRequestId:
      typeof payload.id === 'string' ? payload.id.slice(0, 200) : null,
    finishReason,
    usage,
  }
}

export function nextEventBoundary(buffer: string) {
  const lf = buffer.indexOf('\n\n')
  const crlf = buffer.indexOf('\r\n\r\n')

  if (lf < 0) return crlf < 0 ? null : { index: crlf, length: 4 }
  if (crlf < 0 || lf < crlf) return { index: lf, length: 2 }

  return { index: crlf, length: 4 }
}
