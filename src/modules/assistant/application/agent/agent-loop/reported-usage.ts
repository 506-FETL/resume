import type { AgentRunOptions } from './types'
import type { LanguageModelUsage } from 'ai'

export function reportedUsage(stepUsage: LanguageModelUsage) {
  const inputTokens =
    typeof stepUsage.raw?.prompt_tokens === 'number'
      ? stepUsage.inputTokens
      : undefined

  const outputTokens =
    typeof stepUsage.raw?.completion_tokens === 'number'
      ? stepUsage.outputTokens
      : undefined

  const details = stepUsage.raw?.completion_tokens_details

  // DeepSeek SDK 会把缺失的推理用量补为 0，只有上游确实返回时才展示。
  const reasoningTokens =
    details &&
    typeof details === 'object' &&
    !Array.isArray(details) &&
    typeof details.reasoning_tokens === 'number'
      ? stepUsage.outputTokenDetails.reasoningTokens
      : undefined

  return { inputTokens, outputTokens, reasoningTokens }
}

export function sourceFingerprint(sources: AgentRunOptions['sources']) {
  return JSON.stringify(
    (sources ?? [])
      .map(({ sourceId, versionId }) => [sourceId, versionId])
      .sort(),
  )
}
