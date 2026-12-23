import { request } from './request'
import { ExperienceSourceError } from '../../contracts/types'
import type {
  ExperienceRelationChange,
  ExperienceSearchMatch,
  ExperienceSource,
  ExperienceSourceMetadata,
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

export function listExperienceSources(
  options: {
    query?: string
    kind?: 'files' | 'paste'
    offset?: number
    limit?: number
    signal?: AbortSignal
  } = {},
): Promise<{ items: ExperienceSource[]; total: number; hasMore: boolean }> {
  const { signal, ...input } = options

  return request({ action: 'list', ...input }, { signal })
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
  try {
    return await request(
      { action: 'rename', sourceId, newName: name, expectedName },
      { signal },
    )
  } catch (cause) {
    if (
      !(cause instanceof ExperienceSourceError) ||
      cause.outcome !== 'unknown'
    )
      throw cause

    const current = await readExperienceSource({
      sourceId,
      limit: 1,
      signal,
    }).catch(() => null)

    if (current?.source.name === name) return current.source

    throw cause
  }
}

export async function deleteExperienceSource(
  ownerId: string,
  sourceId: string,
  revision: string,
  signal?: AbortSignal,
): Promise<void> {
  const result = await request<{ deleted: boolean; sourceId: string }>(
    { action: 'delete-archive', sourceId, revision },
    { signal, ownerId },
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
  ownerId: string,
  stamp: string,
  signal?: AbortSignal,
): Promise<void> {
  const result = await request<{ deleted: boolean }>(
    { action: 'remove-confirmed-conversation', conversationId, ownerId, stamp },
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

export async function setExperienceRelations(
  options: RelationTarget & { changes: ExperienceRelationChange[] },
): Promise<ExperienceSourceRelation[]> {
  const { signal, changes, ...target } = options

  try {
    return await request(
      { action: 'set-relations', ...target, changes },
      { signal },
    )
  } catch (cause) {
    if (
      !(cause instanceof ExperienceSourceError) ||
      cause.outcome !== 'unknown'
    )
      throw cause

    const current = await getExperienceRelations({ ...target, signal }).catch(
      () => null,
    )

    if (!current) throw cause

    const versions = new Map(
      current.map((item) => [item.sourceId, item.versionId]),
    )

    if (
      changes.every(
        ({ sourceId, versionId }) =>
          (versions.get(sourceId) ?? null) === versionId,
      )
    )
      return current

    throw cause
  }
}

export function getExperienceSourceMetadata(
  sourceIds: string[],
  signal?: AbortSignal,
  ownerId?: string,
): Promise<{ items: ExperienceSourceMetadata[]; missingIds: string[] }> {
  if (!sourceIds.length) return Promise.resolve({ items: [], missingIds: [] })

  return request({ action: 'metadata', sourceIds }, { signal, ownerId })
}
