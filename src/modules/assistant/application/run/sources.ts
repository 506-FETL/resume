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

  return { prepareRunSources }
}
