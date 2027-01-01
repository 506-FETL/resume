// Provider 能力见官方 models 接口；实际预算继续受本项目代理及任务成本限制。
export const FILE_MODEL = 'files'

export const ASSISTANT_MODEL = 'assistant'

export const MODEL_CONTEXT_LIMITS = {
  model: ASSISTANT_MODEL,
  providerContextTokens: 1_048_576,
  taskContextTokens: 65_536,
  outputTokens: 8192,
  toolReserveTokens: 8192,
  requestMessages: 128,
  requestBytes: 1_048_576,
} as const

export const CONTEXT_BUDGET = {
  tokens: 40_000,
  messages: 72,
  bytes: 480_000,
} as const

export function estimateContextTokens(value: unknown) {
  const text = JSON.stringify(value)
  const nonAscii = text.match(/[^\u0020-\u007E\n\r\t]/g)?.length ?? 0

  return Math.ceil((text.length - nonAscii) / 3 + nonAscii * 1.5)
}
