import { connectionHeaders } from './connections'
import { backgroundFailure } from '@/lib/diagnostics'
import type { ModelDelta, StructuredModelRequest } from '../contracts/stream'
import { QuotaExceededError, type AiQuotaReservation } from '../contracts/quota'

export interface CallLLMExtras {
  requestId?: string
}

interface TurnConnection {
  owner: string
  headers: Record<string, string>
}

interface ModelPorts {
  session: () => Promise<{ access_token: string; user: { id: string } } | null>
  applyReservation: (receipt: AiQuotaReservation, userId: string) => void
  refetchQuota: () => void
}

export function createModelClient(ports: ModelPorts) {
  async function callLLM(req: StructuredModelRequest, signal?: AbortSignal) {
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
      signal,
    )

    return readDeltas(response, ports.refetchQuota)
  }

  function createTurnRequest() {
    // 工具调用后的追问与本轮首个请求必须送往同一连接。
    let target: TurnConnection | undefined

    return (req: Record<string, unknown>, signal?: AbortSignal) =>
      requestLLM(req, signal, async (owner) => {
        if (!target) target = { owner, headers: await connectionHeaders(owner) }
        if (target.owner !== owner)
          throw new Error('登录账号已变更，请重新开始。')

        return target.headers
      })
  }

  async function requestLLM(
    req: CallLLMExtras & Record<string, unknown>,
    signal?: AbortSignal,
    headers = connectionHeaders,
  ): Promise<Response> {
    const {
      model,
      messages = [],
      temperature = 0,
      stream = true,
      requestId: providedRequestId,
      ...rest
    } = req

    const session = await ports.session()
    const token = session?.access_token

    if (!token) {
      throw new Error('用户未登录，无法调用 LLM 服务')
    }

    const requestId = providedRequestId ?? crypto.randomUUID()

    const response = await fetch(
      `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/llm-proxy`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'X-Request-Id': requestId,
          ...(await headers(session.user.id)),
        },
        body: JSON.stringify({
          model,
          messages,
          temperature,
          stream,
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
      // 上游失败后代理已释放预扣，预扣时的余额不再有效。
      (response.ok || response.status === 403) &&
      Number.isFinite(quotaRemaining) &&
      Number.isFinite(quotaDailyLimit) &&
      quotaResetAt
    ) {
      ports.applyReservation(
        {
          remaining: quotaRemaining,
          dailyLimit: quotaDailyLimit,
          resetAt: quotaResetAt,
          unlimited: quotaUnlimited,
        },
        session.user.id,
      )
    }

    if (!response.ok) {
      const failure = await response.json().catch(() => null)

      if (response.status === 403 && failure?.error === 'quota_exceeded')
        throw new QuotaExceededError({
          remaining: failure.remaining,
          dailyLimit: failure.daily_limit,
          resetAt: failure.reset_at,
        })
      if (
        failure?.error === 'connection_error' &&
        typeof failure.message === 'string'
      )
        throw new Error(failure.message)
      if (failure?.error === 'service_not_configured')
        throw new Error('平台 AI 服务尚未配置。')
      if (failure?.error === 'upstream_auth')
        throw new Error('AI 服务鉴权失败，请检查 API Key。')
      if (failure?.error === 'upstream_balance')
        throw new Error('AI 服务商余额不足。')
      if (failure?.error === 'upstream_rate_limited')
        throw new Error('AI 服务请求过于频繁，请稍后重试。')
      if (req.experienceFiles && typeof failure?.message === 'string')
        throw new Error(failure.message)
      if (failure?.error === 'upstream_timeout')
        throw new Error('AI 处理超时，结果未完成，请重试')

      throw new Error(`AI 请求失败（${response.status}），请重试`)
    }

    return response
  }

  return { callLLM, requestLLM, createTurnRequest }
}

async function* readDeltas(
  response: Response,
  refetchQuota: () => void,
): AsyncIterable<ModelDelta> {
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
  } catch (error) {
    // 流返回 200 后仍可能没有交付任何内容，实际退款以服务端余额为准。
    refetchQuota()

    throw error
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
