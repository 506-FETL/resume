import {
  selectedSourceVersions,
  requireSelectedSources,
} from '../../domain/source-scope'
import type { AiUserReference } from '../../contracts/types'
import type {
  ExperienceRelationChange,
  ExperienceSourceMetadata,
  ExperienceSourceRelation,
} from '@/modules/experience/contracts/types'

interface Target {
  target: 'conversation'
  targetId: string
  signal: AbortSignal
}

interface SourcePorts {
  metadata(
    ids: string[],
    signal: AbortSignal,
  ): Promise<{ items: ExperienceSourceMetadata[] }>
  link(
    input: Target & { changes: ExperienceRelationChange[] },
  ): Promise<unknown>
}

export function createRunSources(ports: SourcePorts) {
  async function readMetadata(ids: string[], signal: AbortSignal) {
    const statuses = await Promise.all(
      Array.from({ length: Math.ceil(ids.length / 100) }, (_, index) =>
        ports.metadata(ids.slice(index * 100, (index + 1) * 100), signal),
      ),
    )

    return new Map(
      statuses
        .flatMap((result) => result.items)
        .map((source) => [source.id, source]),
    )
  }

  // 只预检明确选用的来源。提交后仍要重读，不能用提交前的目录决定哪些资料可交给模型。
  async function checkRewriteSources(
    references: AiUserReference[],
    conversationId: string,
    signal: AbortSignal,
  ) {
    const selected = selectedSourceVersions(references)

    if (!selected.size) return

    const available = await readMetadata([...selected.keys()], signal)

    requireSelectedSources(selected, available, conversationId)
  }

  // 压缩与发送共用资料版本和更新时间，避免下一次请求把刚保存的摘要判为过期。
  async function loadRunSources(
    frozenSources: ExperienceSourceRelation[],
    conversationId: string,
    signal: AbortSignal,
  ) {
    const available = await readMetadata(
      frozenSources.map((source) => source.sourceId),
      signal,
    )

    const sources = frozenSources.flatMap((source) => {
      const metadata = available.get(source.sourceId)

      return metadata?.status === 'ready' &&
        (!metadata.conversationId || metadata.conversationId === conversationId)
        ? [
            {
              ...source,
              currentVersionId: metadata.currentVersionId,
              updatedAt: metadata.updatedAt,
            },
          ]
        : []
    })

    return { available, sources }
  }

  async function prepareRunSources(
    frozenSources: ExperienceSourceRelation[],
    references: AiUserReference[],
    conversationId: string,
    signal: AbortSignal,
  ) {
    const { available, sources: runSources } = await loadRunSources(
      frozenSources,
      conversationId,
      signal,
    )

    const selected = selectedSourceVersions(references)

    requireSelectedSources(selected, available, conversationId)

    if (selected.size) {
      signal.throwIfAborted()

      await ports.link({
        target: 'conversation',
        targetId: conversationId,
        changes: [...selected].map(([sourceId, versionId]) => ({
          sourceId,
          versionId,
        })),
        signal,
      })

      signal.throwIfAborted()
    }

    return runSources
  }

  return { loadRunSources, prepareRunSources, checkRewriteSources }
}
