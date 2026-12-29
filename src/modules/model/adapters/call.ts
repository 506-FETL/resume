import { backgroundFailure } from '@/lib/diagnostics'
import type { ModelDelta, StructuredModelRequest } from '../contracts/stream'
import { QuotaExceededError, type AiQuotaReservation } from '../contracts/quota'

// callLLM 的额度相关扩展参数：action（本次调用用途标记）。
// 仅作无害透传，服务端不据此扣费（cost 完全由服务端根据 payload 权威判定）。
export interface CallLLMExtras {
  action?: string
  requestId?: string
}

interface ModelPorts {
  session: () => Promise<{ access_token: string; user: { id: string } } | null>
  captureReservation: (userId: string) => (receipt: AiQuotaReservation) => void
}

export function createModelClient(ports: ModelPorts) {
  async function callLLM(
    req: StructuredModelRequest,
    abortController?: AbortController,
  ) {
    const controller = abortController ?? new AbortController()
    const { maxTokens, reasoning, ...parameters } = req

    const response = await requestLLM(
      {
        ...parameters,
        response_format: { type: 'json_object' },
        max_tokens: maxTokens,
        ...(reasoning && {
          thinking: { type: 'enabled' },
          reasoning_effort: reasoning,
        }),
      },
      controller.signal,
    )

    return readDeltas(response)
  }

  async function requestLLM(
    req: CallLLMExtras & Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<Response> {
    const {
      model,
      messages = [],
      temperature = 0,
      stream = true,
      action,
      requestId: providedRequestId,
      ...rest
    } = req

    const session = await ports.session()
    const token = session?.access_token

    if (!token) {
      throw new Error('用户未登录，无法调用 LLM 服务')
    }

    const applyReservation = ports.captureReservation(session.user.id)
    const requestId = providedRequestId ?? crypto.randomUUID()

    const response = await fetch(
      `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/llm-proxy`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'X-Request-Id': requestId,
        },
        body: JSON.stringify({
          model,
          messages,
          temperature,
          stream,
          // action 仅作无害透传（服务端不据此扣费）
          ...(action !== undefined ? { action } : {}),
          ...rest,
          ...(typeof rest.thinking === 'boolean' && {
            thinking: { type: rest.thinking ? 'enabled' : 'disabled' },
          }),
        }),
        signal,
      },
    )

    const quotaRemaining = Number(
      response.headers.get('x-ai-quota-remaining') ?? Number.NaN,
    )

    const quotaDailyLimit = Number(
      response.headers.get('x-ai-quota-daily-limit') ?? Number.NaN,
    )

    const quotaResetAt = response.headers.get('x-ai-quota-reset-at')

    const quotaUnlimited =
      response.headers.get('x-ai-quota-unlimited') === 'true'

    if (
      Number.isFinite(quotaRemaining) &&
      Number.isFinite(quotaDailyLimit) &&
      quotaResetAt
    ) {
      applyReservation({
        remaining: quotaRemaining,
        dailyLimit: quotaDailyLimit,
        resetAt: quotaResetAt,
        unlimited: quotaUnlimited,
      })
    }

    if (!response.ok) {
      const errorText = await response.text()
      let errorCode: string | undefined
      let fileMessage: string | undefined

      // 额度超限：抛出可识别的 QuotaExceededError，供上层兜底处理（本阶段不做专门 UI）
      try {
        const parsed = JSON.parse(errorText) as {
          error?: string
          message?: string
          remaining?: number
          daily_limit?: number
          reset_at?: string
        }

        errorCode = parsed?.error

        if (req.experienceFiles && typeof parsed?.message === 'string')
          fileMessage = parsed.message

        if (response.status === 403 && errorCode === 'quota_exceeded') {
          throw new QuotaExceededError({
            remaining: parsed.remaining,
            dailyLimit: parsed.daily_limit,
            resetAt: parsed.reset_at,
          })
        }
      } catch (e) {
        if (e instanceof QuotaExceededError) throw e
        // JSON 解析失败则回退到通用错误
      }

      if (fileMessage) throw new Error(fileMessage)
      if (errorCode === 'upstream_timeout')
        throw new Error('AI 处理超时，结果未完成，请重试')

      throw new Error(`LLM request failed: ${response.status} ${errorText}`)
    }

    return response
  }

  return { callLLM, requestLLM }
}

async function* readDeltas(response: Response): AsyncIterable<ModelDelta> {
  if (!response.body) throw new Error('模型响应缺少数据流')

  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let buffer = ''
  let data: string[] = []
  let event = ''

  try {
    while (true) {
      const { done, value } = await reader.read()

      buffer += decoder.decode(value, { stream: !done })

      // 跨块的 CRLF 只能算一个换行，延迟到下一个字节再消费末尾的 CR。
      let start = 0

      for (let i = 0; i < buffer.length; i++) {
        if (buffer[i] !== '\n' && buffer[i] !== '\r') continue
        if (buffer[i] === '\r' && i === buffer.length - 1 && !done) break

        const line = buffer.slice(start, i)

        if (buffer[i] === '\r' && buffer[i + 1] === '\n') i++

        start = i + 1

        if (line) {
          if (line.startsWith('data:'))
            data.push(line.slice(5).replace(/^ /, ''))
          if (line.startsWith('event:')) event = line.slice(6).trim()

          continue
        }
        if (event === 'error') throw new Error('模型返回错误事件')

        event = ''

        if (!data.length) continue

        const payload = data.join('\n')

        data = []

        if (payload.trim() === '[DONE]') return

        yield* decodeDelta(payload)
      }

      buffer = buffer.slice(start)

      if (done) throw new Error('模型响应中断')
    }
  } finally {
    await reader.cancel().catch(backgroundFailure.cleanup)
    reader.releaseLock()
  }
}

function* decodeDelta(payload: string): Iterable<ModelDelta> {
  let chunk

  try {
    chunk = JSON.parse(payload)
  } catch {
    throw new Error('模型响应格式错误')
  }

  if (chunk?.error || !Array.isArray(chunk?.choices))
    throw new Error('模型响应异常')
  if (!chunk.choices.length && chunk.usage) return

  const choice = chunk.choices[0]

  if (!choice?.delta || typeof choice.delta !== 'object')
    throw new Error('模型回复缺少增量')

  const { delta, finish_reason } = choice
  const content = delta.content ?? undefined
  const reasoning = delta.reasoning_content ?? undefined
  const finishReason = finish_reason ?? undefined

  if (
    [content, reasoning, finishReason].some(
      (v) => v !== undefined && typeof v !== 'string',
    )
  )
    throw new Error('模型回复字段格式错误')

  yield { content, reasoning, finishReason }
}
