import type {
  OpenedDocument,
  DocumentSource,
} from '@/modules/resume/adapters/open-document'
import type {
  EditorMode,
  ResumeLoadResult,
} from '@/modules/resume/store/helpers/sync-service'

export interface DocumentSlice {
  mode: EditorMode
  currentResumeId: string | null
  documentDisplayName: string | null
  documentUpdatedAt: string | null
  documentParentResumeId: string | null
  docManager: OpenedDocument['manager'] | null
  docHandle: OpenedDocument['handle'] | null
  cleanupFns: Array<() => void>
  isInitialized: boolean
  cloudAppearanceStatus: ResumeLoadResult['cloudAppearanceStatus']
  docHasPersistedAppearance: boolean
  appearanceDirty: boolean
  entryIdMigrationReady: boolean
  documentChangeRevision: number
  documentWriteFailed: boolean
  documentSessionId: number
  saveOffline:
    | ((
        snapshot: ResumeLoadResult['snapshot'],
        revision: number,
        isStable: () => boolean,
      ) => Promise<void>)
    | null

  loadResumeData: (
    resumeId: string,
    options?: ResumeLoadOptions,
  ) => Promise<ResumeLoadResult>
  cleanup: () => void
}

export interface ResumeLoadOptions {
  preloadTemplate?: (
    binding: import('@/modules/resume/contracts/schema/template-binding').ResumeTemplateBinding,
  ) => void
  source?: DocumentSource
}
