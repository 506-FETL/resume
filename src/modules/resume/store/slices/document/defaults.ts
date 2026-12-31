import type { DocumentSlice } from './types'

export const documentDefaults: Omit<
  DocumentSlice,
  'loadResumeData' | 'cleanup'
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
  hasCloudAppearance: false,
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
