import type { DocumentSlice } from './types'

export const documentDefaults: Pick<
  DocumentSlice,
  | 'mode'
  | 'currentResumeId'
  | 'documentDisplayName'
  | 'documentUpdatedAt'
  | 'documentParentResumeId'
  | 'docManager'
  | 'docHandle'
  | 'cleanupFns'
  | 'isInitialized'
  | 'cloudAppearanceStatus'
  | 'docHasPersistedAppearance'
  | 'appearanceDirty'
  | 'entryIdMigrationReady'
  | 'documentChangeRevision'
  | 'documentWriteFailed'
  | 'documentSessionId'
  | 'saveOffline'
> = {
  mode: null,
  currentResumeId: null,
  documentDisplayName: null,
  documentUpdatedAt: null,
  documentParentResumeId: null,
  docManager: null,
  docHandle: null,
  cleanupFns: [],
  isInitialized: false,
  cloudAppearanceStatus: 'not_applicable',
  docHasPersistedAppearance: false,
  appearanceDirty: false,
  entryIdMigrationReady: false,
  documentChangeRevision: 0,
  documentWriteFailed: false,
  documentSessionId: 0,
  saveOffline: null,
}

export class ResumeLoadSupersededError extends Error {
  constructor() {
    super('简历加载已被新的请求替代')
    this.name = 'ResumeLoadSupersededError'
  }
}
