import type { CitationLinks } from '@/modules/assistant/contracts/citation'
import type {
  AiMessage,
  AiMessagePart,
} from '@/modules/assistant/contracts/types'
import type { ExperienceSourceReference } from '@/modules/experience/contracts/types'
import { collectCitationEvidence } from './citation-evidence'
import type { CitationEvidence } from './citation-evidence'

function evidenceKey(source: CitationEvidence) {
  return JSON.stringify([
    source.sourceId,
    source.versionId,
    'block' in source ? source.block.id : null,
    'page' in source ? source.page : null,
    'sheet' in source ? source.sheet : null,
  ])
}

export function createCitationEvidenceRetainer(
  history: AiMessage[],
  sources: ExperienceSourceReference[],
  parse: CitationLinks['parse'],
) {
  const allowed = new Set(
    sources.map((source) => `${source.sourceId}:${source.versionId}`),
  )

  const evidence = collectCitationEvidence(
    history
      .filter((message) => message.role === 'assistant')
      .flatMap((message) => message.parts),
  )

  const known = new Map(
    evidence
      .filter((item) => allowed.has(`${item.sourceId}:${item.versionId}`))
      .map((item) => [evidenceKey(item), item]),
  )

  return (parts: AiMessagePart[]): AiMessagePart[] => {
    const result: AiMessagePart[] = parts.filter(
      (part) => part.type !== 'citation-evidence',
    )

    const cited = new Map<string, CitationEvidence>()

    for (const part of parts)
      if (part.type === 'citation-evidence') {
        for (const source of part.sources)
          cited.set(evidenceKey(source), source)
      }

    for (const part of result) {
      if (part.type !== 'text') continue

      for (const match of part.text.matchAll(/https?:\/\/[^\s<>)]+/g)) {
        const target = parse(match[0])

        if (!target) continue

        const key = JSON.stringify([
          target.sourceId,
          target.versionId,
          target.blockId,
          target.page,
          target.sheet,
        ])

        const source = known.get(key)

        if (source) cited.set(key, source)
      }
    }

    // 只随回复保留实际引用的旧证据，分页回看不依赖整段工具历史。
    if (cited.size)
      result.push({ type: 'citation-evidence', sources: [...cited.values()] })

    return result
  }
}
