const DEFAULT_CHAT = 'deepseek-v4-pro'
const DEFAULT_FAST = 'deepseek-flash'

// 旧会话仍可能携带原模型名。客户端只选择任务，实际地址和模型永远由服务端决定。
export function acceptedModel(model: unknown, files: boolean) {
  return files
    ? model === 'files' || model === DEFAULT_FAST
    : model === undefined || model === 'assistant' || model === DEFAULT_CHAT
}

export function modelProfile(
  read: (name: string) => string | undefined = () => undefined,
) {
  const url = new URL(
    read('MODEL_BASE_URL')?.trim() || 'https://api.deepseek.com',
  )

  const local = ['localhost', '127.0.0.1', 'host.docker.internal'].includes(
    url.hostname,
  )

  const protocol = read('MODEL_PROTOCOL')?.trim() || 'deepseek'

  if (
    !['deepseek', 'openai'].includes(protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))
  )
    throw new Error('请检查模型协议或服务地址。')

  const base = url.href.replace(/\/+$/, '')
  const fast = read('MODEL_FAST')?.trim() || DEFAULT_FAST

  return {
    completions: base + '/chat/completions',
    files: base + '/files',
    deepseek: protocol === 'deepseek',
    assistant: read('MODEL_CHAT')?.trim() || DEFAULT_CHAT,
    fileModel: read('MODEL_FILES')?.trim() || fast,
    importModel: read('MODEL_IMPORT')?.trim() || fast,
    jobModel: read('MODEL_JOB')?.trim() || fast,
  }
}

export type ModelProfile = ReturnType<typeof modelProfile>

// GPT 的推理预算与输出共用上限。Luna 在 Chat Completions 调用工具时须关闭推理。
export function completionParameters(
  model: string,
  maxTokens?: unknown,
  temperature?: number,
) {
  if (/^gpt-(?:6[.-]|5\.6(?:-|$))/.test(model))
    return {
      reasoning_effort: model.startsWith('gpt-6.') ? 'low' : 'none',
      ...(maxTokens !== undefined && { max_completion_tokens: maxTokens }),
    }

  return {
    ...(maxTokens !== undefined && { max_tokens: maxTokens }),
    ...(temperature !== undefined && { temperature }),
  }
}
