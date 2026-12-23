import { readOfflineDocument } from '@/composition/resume/document/open'
import dayjs from 'dayjs'
import type { StoreApi } from 'zustand'
import type { ResumeState } from '../../form'
import { mapSnapshotToState } from '@/modules/resume/domain/snapshot'
import type { ResumeLoadResult } from '../../helpers/sync-service'
import type { ResumeLoadOptions } from './types'

export async function loadOfflineDocument(
  set: StoreApi<ResumeState>['setState'],
  resumeId: string,
  assertCurrentRequest: () => void,
  preloadTemplate?: ResumeLoadOptions['preloadTemplate'],
): Promise<ResumeLoadResult> {
  const offlineResume = await readOfflineDocument(resumeId)

  assertCurrentRequest()

  if (!offlineResume) {
    throw new Error('离线简历不存在')
  }

  const {
    snapshot,
    displayName,
    parentResumeId,
    updatedAt,
    hasPersistedAppearance,
  } = offlineResume

  if (snapshot.templateBinding) preloadTemplate?.(snapshot.templateBinding)

  set({
    ...mapSnapshotToState(snapshot),
    isSyncing: false,
    pendingChanges: false,
    syncError: null,
    mode: 'offline',
    documentDisplayName: displayName,
    documentParentResumeId: parentResumeId,
    isInitialized: true,
    lastSyncTime: updatedAt ? dayjs(updatedAt).valueOf() : null,
    cloudAppearanceStatus: 'not_applicable',
    docHasPersistedAppearance: hasPersistedAppearance,
    appearanceDirty: false,
    entryIdMigrationReady: false,
    documentChangeRevision: 0,
  })

  return {
    snapshot,
    hasPersistedAppearance,
    cloudAppearanceStatus: 'not_applicable',
    mode: 'offline',
  }
}
