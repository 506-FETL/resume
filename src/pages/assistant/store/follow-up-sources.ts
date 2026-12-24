import type { AiMessage } from '@/modules/assistant/contracts/types'
import type { ExperienceSourceRelation } from '@/modules/experience/contracts/types'

export function restoreFileVersions(
  sources: ExperienceSourceRelation[],
  history: AiMessage[],
  ownerId: string,
  conversationId: string | null,
): ExperienceSourceRelation[] {
  if (!conversationId || !sources.length) return sources

  const versions = new Map<string, string>()

  for (let index = history.length - 1; index >= 0; index--) {
    const message = history[index]

    if (message.userId !== ownerId || message.conversationId !== conversationId)
      continue

    if (message.role === 'assistant') {
      for (const part of message.parts) {
        if (part.type !== 'citation-evidence') continue

        for (const ref of part.sources)
          if ('file' in ref && !versions.has(ref.sourceId))
            versions.set(ref.sourceId, ref.versionId)
      }

      continue
    }

    const previous = message.parts.find((part) => part.type === 'source-scope')
    const carried = previous?.sources.filter((source) => source.usedFileVersion)

    for (const source of carried ?? [])
      if (!versions.has(source.sourceId))
        versions.set(source.sourceId, source.versionId)

    // 上次的快照已经继承更早的阅读记录；用户新选的附件会结束此前的版本选择。
    if (
      carried?.length ||
      message.parts.some(
        (part) => part.type === 'reference' && part.kind === 'experience',
      )
    )
      break
  }

  return sources.map((source) => {
    const versionId = versions.get(source.sourceId)

    return versionId ? { ...source, versionId, usedFileVersion: true } : source
  })
}
