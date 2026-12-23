import type { AgentRunOptions } from './types'

export function sourceFingerprint(sources: AgentRunOptions['sources']) {
  return JSON.stringify(
    (sources ?? [])
      .map(({ sourceId, versionId }) => [sourceId, versionId])
      .sort(),
  )
}
