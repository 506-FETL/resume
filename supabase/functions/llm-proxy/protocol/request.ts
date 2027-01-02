import {
  modelProfile,
  acceptedModel,
  completionParameters,
} from '../../shared/model-profile.ts'
import { isExperienceFiles, validateContent } from '../files/file-request.ts'
import { isRecord } from './values.ts'
import type { LLMProxyRequest } from './types.ts'

const ALLOWED_ROLES = new Set(['system', 'user', 'assistant', 'tool'])

const ALLOWED_REASONING_EFFORT = new Set(['low', 'medium', 'high'])

function validateMessages(value: unknown): value is Record<string, unknown>[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 128)
    return false

  return value.every(
    (message) =>
      isRecord(message) &&
      typeof message.role === 'string' &&
      ALLOWED_ROLES.has(message.role) &&
      ('content' in message || 'tool_calls' in message),
  )
}

function validateTools(value: unknown) {
  if (value === undefined) return true
  if (!Array.isArray(value) || value.length > 64) return false

  return value.every((tool) => {
    if (!isRecord(tool) || tool.type !== 'function' || !isRecord(tool.function))
      return false

    const name = tool.function.name

    return (
      typeof name === 'string' &&
      /^\w[\w-]{0,63}$/u.test(name) &&
      JSON.stringify(tool).length <= 32_768
    )
  })
}

export function validateRequest(value: unknown) {
  if (!isRecord(value)) return { ok: false as const, code: 'invalid_request' }

  const request = value as LLMProxyRequest

  const files = request.experienceFiles

  if (files !== undefined && !isExperienceFiles(files))
    return { ok: false as const, code: 'invalid_file_references' }
  if (!acceptedModel(request.model, Boolean(files)))
    return { ok: false as const, code: 'unsupported_model' }
  if (!validateMessages(request.messages))
    return { ok: false as const, code: 'invalid_request' }

  const content = validateContent(request.messages, Boolean(files))

  if (!content) return { ok: false as const, code: 'invalid_message_content' }
  if (
    request.temperature !== undefined &&
    (typeof request.temperature !== 'number' ||
      !Number.isFinite(request.temperature) ||
      request.temperature < 0 ||
      request.temperature > 2)
  ) {
    return { ok: false as const, code: 'invalid_request' }
  }
  if (
    request.max_tokens !== undefined &&
    (!Number.isInteger(request.max_tokens) ||
      (request.max_tokens as number) < 1 ||
      (request.max_tokens as number) > 16_384)
  ) {
    return { ok: false as const, code: 'invalid_request' }
  }
  if (request.stream !== undefined && typeof request.stream !== 'boolean')
    return { ok: false as const, code: 'invalid_request' }
  if (!validateTools(request.tools))
    return { ok: false as const, code: 'invalid_request' }
  if (
    request.thinking !== undefined &&
    (!isRecord(request.thinking) ||
      !['enabled', 'disabled'].includes(String(request.thinking.type)))
  ) {
    return { ok: false as const, code: 'invalid_request' }
  }
  if (
    request.reasoning_effort !== undefined &&
    (typeof request.reasoning_effort !== 'string' ||
      !ALLOWED_REASONING_EFFORT.has(request.reasoning_effort))
  ) {
    return { ok: false as const, code: 'invalid_request' }
  }

  return {
    ok: true as const,
    request,
    files,
    ...content,
    messages: request.messages,
    stream: request.stream ?? true,
    temperature: request.temperature ?? 0,
  }
}

export function buildUpstreamBody(
  validated: ReturnType<typeof validateRequest> & { ok: true },
  messages = validated.messages,
  profile = modelProfile(),
) {
  const request = validated.request

  const model = validated.files ? profile.fileModel : profile.assistant
  const system = messages[0]

  if (
    request.tools &&
    system?.role === 'system' &&
    typeof system.content === 'string'
  ) {
    messages = [
      {
        ...system,
        content:
          system.content +
          '\n当前配置的模型 ID 为 ' +
          JSON.stringify(model) +
          '。',
      },
      ...messages.slice(1),
    ]
  }

  const body: Record<string, unknown> = {
    model,
    messages,
    ...completionParameters(model, request.max_tokens, validated.temperature),
    stream: validated.stream,
  }

  if (validated.stream) body.stream_options = { include_usage: true }
  if (request.response_format !== undefined)
    body.response_format = request.response_format
  if (request.tools !== undefined) body.tools = request.tools
  if (request.tool_choice !== undefined) body.tool_choice = request.tool_choice
  if (!profile.deepseek) return body
  if (request.thinking !== undefined) body.thinking = request.thinking
  if (request.reasoning_effort !== undefined)
    body.reasoning_effort = request.reasoning_effort

  return body
}
