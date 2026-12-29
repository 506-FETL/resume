import type { StateCreator } from 'zustand'
import type { listExperienceSources } from '@/modules/experience/adapters/remote/api'
import type {
  ExperienceSource,
  ExperienceSourceReadResult,
  ExperienceSourceMetadata,
} from '@/modules/experience/contracts/types'

export type SourcePage = Awaited<ReturnType<typeof listExperienceSources>>

export type SourceMetadataState =
  | { status: 'loading' }
  | { status: 'ready'; source: ExperienceSourceMetadata }
  | { status: 'missing' }
  | { status: 'error'; error: string }

export interface ExperienceStore {
  ownerId: string | null
  // 仅供写操作和引用更新识别切号与版本变化。
  generation: number
  revision: number
  read: (
    sourceId: string,
    versionId?: string,
    offset?: number,
    refresh?: boolean,
    blockIds?: string[],
    limit?: number,
  ) => Promise<ExperienceSourceReadResult>
  original: (sourceId: string, versionId: string) => Promise<Blob>
  invalidate: (sourceId?: string) => void
  rename: (
    sourceId: string,
    name: string,
    expectedName: string,
    signal?: AbortSignal,
  ) => Promise<ExperienceSource>
  remove: (
    sourceId: string,
    revision: string,
    signal?: AbortSignal,
  ) => Promise<void>
}

export type ExperienceSlice<K extends keyof ExperienceStore> = StateCreator<
  ExperienceStore,
  [],
  [],
  Pick<ExperienceStore, K>
>
