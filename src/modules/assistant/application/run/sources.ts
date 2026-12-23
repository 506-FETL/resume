import type { AiUserReference } from '../../contracts/types'
import type {
  ExperienceSourceReference,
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
  relations(target: Target): Promise<ExperienceSourceRelation[]>
  link(
    input: Target & { references: ExperienceSourceReference[] },
  ): Promise<unknown>
}

export function createRunSources(ports: SourcePorts) {
  // 压缩与发送共用资料版本和更新时间，避免下一次请求把刚保存的摘要判为过期。
  async function loadRunSources(
    frozenSources: ExperienceSourceRelation[],
    conversationId: string,
    signal: AbortSignal,
  ) {
    const statuses = await Promise.all(
      Array.from(
        { length: Math.ceil(frozenSources.length / 100) },
        (_, index) =>
          ports.metadata(
            frozenSources
              .slice(index * 100, (index + 1) * 100)
              .map((source) => source.sourceId),
            signal,
          ),
      ),
    )

    const available = new Map(
      statuses
        .flatMap((result) => result.items)
        .map((source) => [source.id, source]),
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
    onLinked: () => void,
  ) {
    const { available, sources: runSources } = await loadRunSources(
      frozenSources,
      conversationId,
      signal,
    )

    const selectedSources = references
      .filter(
        (reference) =>
          reference.type === 'reference' && reference.kind === 'experience',
      )
      .map((reference) => ({
        sourceId: reference.id,
        versionId: reference.versionId,
        name: reference.label,
      }))

    if (
      selectedSources.some((source) => {
        const metadata = available.get(source.sourceId)

        return (
          metadata?.conversationId && metadata.conversationId !== conversationId
        )
      })
    )
      throw new Error('附件属于其他对话，请移除后在当前对话重新上传。')

    if (selectedSources.length) {
      signal.throwIfAborted()

      const existing = await ports.relations({
        target: 'conversation',
        targetId: conversationId,
        signal,
      })

      const nextSources = [
        ...new Map(
          [...existing, ...selectedSources].map((source) => [
            source.sourceId,
            source,
          ]),
        ).values(),
      ]

      signal.throwIfAborted()

      await ports.link({
        target: 'conversation',
        targetId: conversationId,
        references: nextSources,
        signal,
      })

      onLinked()
    }

    return runSources
  }

  return { loadRunSources, prepareRunSources }
}
