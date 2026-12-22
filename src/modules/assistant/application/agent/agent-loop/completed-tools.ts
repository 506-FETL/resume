import type { AiMessagePart } from '@/modules/assistant/contracts/types'

export function mergeCompletedTools(
  parts: AiMessagePart[],
  completedTools: ReadonlyMap<
    string,
    Extract<AiMessagePart, { type: 'tool-call' }>
  >,
) {
  const observedTools = new Set<string>()

  const finalParts = parts.map((part) => {
    if (part.type !== 'tool-call') return part

    observedTools.add(part.toolCallId)

    return completedTools.get(part.toolCallId) ?? part
  })

  for (const [id, part] of completedTools) {
    if (!observedTools.has(id)) finalParts.push(part)
  }

  return finalParts
}
