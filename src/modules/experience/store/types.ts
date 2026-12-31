import type { StateCreator } from 'zustand'
import type { listArchivePage } from '@/modules/experience/adapters/remote/list-page'
import type {
  ExperienceSource,
  ExperienceSourceReadResult,
  ExperienceSourceMetadata,
} from '@/modules/experience/contracts/types'

export type SourcePage = Awaited<ReturnType<typeof listArchivePage>>

export type SourceMetadataState =
  | { status: 'loading' }
  | { status: 'ready'; source: ExperienceSourceMetadata }
  | { status: 'missing' }
  | { status: 'error'; error: string }

export interface ExperienceStore {
  ownerId: string | null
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
    versionId: string | null,
    signal?: AbortSignal,
  ) => Promise<void>
}

export type ExperienceSlice<K extends keyof ExperienceStore> = StateCreator<
  ExperienceStore,
  [],
  [],
  Pick<ExperienceStore, K>
>
