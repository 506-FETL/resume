import { resolveTemplateBinding } from '@/modules/template/application/lazy-defaults'
import { readOfflineDocument } from '@/modules/resume/adapters/open-document'
import { updateOfflineResume } from '@/modules/resume/adapters/indexeddb/mutations'
import dayjs from 'dayjs'
import type { StoreApi } from 'zustand'
import useResumeConfigStore from '@/modules/resume/store/config'
import type { ResumeState } from '@/modules/resume/store/form'
import { mapSnapshotToState } from '@/modules/resume/domain/snapshot'
import type { ResumeLoadResult } from '@/modules/resume/store/helpers/sync-service'
import type { ResumeLoadOptions } from './types'

export async function loadOfflineDocument(
  set: StoreApi<ResumeState>['setState'],
  resumeId: string,
  assertCurrentRequest: () => void,
  preloadTemplate?: ResumeLoadOptions['preloadTemplate'],
): Promise<ResumeLoadResult> {
  const offlineResume = await readOfflineDocument(
    resolveTemplateBinding,
    resumeId,
  )

  assertCurrentRequest()

  if (!offlineResume) {
    throw new Error('离线简历不存在')
  }

  const { displayName, parentResumeId, updatedAt, hasPersistedAppearance } =
    offlineResume

  const { snapshot } = offlineResume
  let expectedUpdatedAt = updatedAt

  if (snapshot.templateBinding) preloadTemplate?.(snapshot.templateBinding)

  useResumeConfigStore.getState().hydrateFromSnapshot(snapshot)

  set({
    ...mapSnapshotToState(snapshot),
    async saveOffline(snapshot) {
      expectedUpdatedAt = await updateOfflineResume(resumeId, {
        expectedUpdatedAt,
        snapshot,
      })
    },
    isSyncing: false,
    pendingChanges: false,
    syncError: null,
    mode: 'offline',
    documentDisplayName: displayName,
    documentUpdatedAt: updatedAt ?? null,
    documentParentResumeId: parentResumeId,
    isInitialized: true,
    lastSyncTime: updatedAt ? dayjs(updatedAt).valueOf() : null,
    cloudAppearanceStatus: 'not_applicable',
    docHasPersistedAppearance: hasPersistedAppearance,
    appearanceDirty: false,
    entryIdMigrationReady: false,
    documentChangeRevision: 0,
    documentWriteFailed: false,
  })

  return {
    snapshot,
    hasPersistedAppearance,
    cloudAppearanceStatus: 'not_applicable',
    mode: 'offline',
  }
}
