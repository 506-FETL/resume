import type {
  OpenedDocument,
  DocumentSource,
} from '@/modules/resume/adapters/open-document'
import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'

export interface DocumentSlice {
  mode: 'online' | 'offline' | null
  currentResumeId: string | null
  documentDisplayName: string | null
  documentUpdatedAt: string | null
  documentParentResumeId: string | null
  docManager: OpenedDocument['manager'] | null
  docHandle: OpenedDocument['handle'] | null
  cleanupFns: Array<() => void>
  isInitialized: boolean
  hasCloudAppearance: boolean
  documentChangeRevision: number
  documentWriteFailed: boolean
  documentSessionId: number
  saveOffline: ((snapshot: PersistedResumeSnapshot) => Promise<void>) | null

  loadResumeData: (
    resumeId: string,
    options?: ResumeLoadOptions,
  ) => Promise<void>
  cleanup: () => void
}

export interface ResumeLoadOptions {
  preloadTemplate?: (
    binding: import('@/modules/resume/contracts/schema/template-binding').ResumeTemplateBinding,
  ) => void
  source?: DocumentSource
}
