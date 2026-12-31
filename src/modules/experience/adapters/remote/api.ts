import { request } from './request'
import { ExperienceSourceError } from '../../contracts/types'
import type {
  ExperienceRelationChange,
  ExperienceSearchMatch,
  ExperienceSource,
  ExperienceSourceReadResult,
  ExperienceSourceReference,
  ExperienceSourceRelation,
} from '../../contracts/types'

type ReadOptions = {
  sourceId: string
  versionId?: string
  signal?: AbortSignal
}

type RelationTarget = {
  target: 'conversation' | 'resume'
  targetId: string
  signal?: AbortSignal
}

export function readExperienceSource(
  options: ReadOptions & {
    offset?: number
    limit?: number
    blockIds?: string[]
  },
): Promise<ExperienceSourceReadResult> {
  const { signal, ...input } = options

  return request({ action: 'read', ...input }, { signal })
}

export function downloadExperienceSource(options: ReadOptions): Promise<Blob> {
  const { signal, ...input } = options

  return request({ action: 'download', ...input }, { signal, download: true })
}

export function readExperienceSourceText(
  options: ReadOptions & { versionId: string },
): Promise<{ text: string }> {
  const { signal, ...input } = options

  return request({ action: 'text', ...input }, { signal })
}

export async function renameExperienceSource(
  sourceId: string,
  name: string,
  expectedName: string,
  signal?: AbortSignal,
): Promise<ExperienceSource> {
  const source = await request<ExperienceSource>(
    { action: 'rename', sourceId, newName: name, expectedName },
    { signal },
  )

  if (source?.id !== sourceId || !source.name)
    throw new ExperienceSourceError(
      '未能确认资料名称，请刷新后核对。',
      'rename_unknown',
      'unknown',
    )

  return source
}

export async function deleteExperienceSource(
  sourceId: string,
  versionId: string | null,
  signal?: AbortSignal,
): Promise<void> {
  const result = await request<{ deleted: boolean; sourceId: string }>(
    { action: 'delete-archive', sourceId, versionId },
    { signal },
  )

  if (result?.deleted !== true || result.sourceId !== sourceId)
    throw new ExperienceSourceError(
      '删除结果待核对，请重试。',
      'removal_unknown',
      'unknown',
    )
}

export async function deleteConversationExperienceSources(
  conversationId: string,
  signal?: AbortSignal,
): Promise<void> {
  const result = await request<{ deleted: boolean }>(
    { action: 'remove-confirmed-conversation', conversationId },
    { signal },
  )

  if (result?.deleted !== true)
    throw new ExperienceSourceError(
      '会话清理结果待核对，请重试。',
      'removal_unknown',
      'unknown',
    )
}

export function searchExperienceSources(options: {
  query: string
  sourceIds: string[]
  references?: Pick<ExperienceSourceReference, 'sourceId' | 'versionId'>[]
  searchFilesByName?: true
  limit?: number
  signal?: AbortSignal
}): Promise<{
  matches: ExperienceSearchMatch[]
  fileCandidates?: ExperienceSourceReference[]
}> {
  const { signal, ...input } = options

  return request({ action: 'search', ...input }, { signal })
}

export function getExperienceRelations(
  options: RelationTarget,
): Promise<ExperienceSourceRelation[]> {
  const { signal, ...input } = options

  return request({ action: 'relations', ...input }, { signal })
}

export function setExperienceRelations(
  options: RelationTarget & { changes: ExperienceRelationChange[] },
): Promise<ExperienceSourceRelation[]> {
  const { signal, changes, ...target } = options

  return request({ action: 'set-relations', ...target, changes }, { signal })
}
