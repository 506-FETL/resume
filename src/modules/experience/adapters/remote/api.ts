import { request } from './request'
import type {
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

export function renameExperienceSource(
  sourceId: string,
  name: string,
  signal?: AbortSignal,
): Promise<ExperienceSource> {
  return request({ action: 'rename', sourceId, name }, { signal })
}

export async function deleteExperienceSource(
  sourceId: string,
  signal?: AbortSignal,
): Promise<void> {
  await request({ action: 'delete', sourceId }, { signal })
}

export async function deleteConversationExperienceSources(
  conversationId: string,
  signal?: AbortSignal,
): Promise<void> {
  await request({ action: 'delete-conversation', conversationId }, { signal })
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
  options: RelationTarget & { references: ExperienceSourceReference[] },
): Promise<ExperienceSourceReference[]> {
  const { signal, ...input } = options

  return request({ action: 'set-relations', ...input }, { signal })
}

export function getExperienceSourceMetadata(
  sourceIds: string[],
  signal?: AbortSignal,
): Promise<{ items: ExperienceSourceMetadata[]; missingIds: string[] }> {
  if (!sourceIds.length) return Promise.resolve({ items: [], missingIds: [] })

  return request({ action: 'metadata', sourceIds }, { signal })
}
