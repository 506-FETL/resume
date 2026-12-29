import { resolveTemplateBinding } from '@/modules/template/application/lazy-defaults'
import { readOfflineDocument } from '@/modules/resume/adapters/open-document'
import { updateOfflineResume } from '@/modules/resume/adapters/indexeddb/mutations'
import dayjs from 'dayjs'
import isEqual from 'es-toolkit/compat/isEqual'
import type { StoreApi } from 'zustand'
import useResumeConfigStore from '@/modules/resume/store/config'
import type { ResumeState } from '@/modules/resume/store/form'
import { OfflineDocumentConflict } from '@/modules/resume/domain/offline-document'
import { mapSnapshotToState } from '@/modules/resume/domain/snapshot'
import type { ResumeLoadResult } from '@/modules/resume/store/helpers/sync-service'
import type { ResumeLoadOptions } from './types'

type Snapshot = ResumeLoadResult['snapshot']

function createOfflineSave(
  set: StoreApi<ResumeState>['setState'],
  resumeId: string,
  initial: Snapshot,
  conflict?: OfflineDocumentConflict,
) {
  let base = structuredClone(initial)
  let confirmedRevision = -1
  let blocked = conflict && { revision: 0, conflict }

  return async (
    snapshot: Snapshot,
    revision: number,
    isStable: () => boolean,
  ) => {
    if (revision <= confirmedRevision) return
    if (blocked?.revision === revision) throw blocked.conflict

    let merged: Snapshot | undefined

    try {
      merged = await updateOfflineResume(resumeId, { base, snapshot })
    } catch (error) {
      if (error instanceof OfflineDocumentConflict)
        blocked = { revision, conflict: error }

      throw error
    }

    // 后续排队的输入仍基于本页看到的值，不能把尚未展示的他端改动当作原值。
    confirmedRevision = revision
    blocked = undefined
    base = snapshot

    if (!merged || !isStable()) return

    const config = useResumeConfigStore.getState()

    // 精细间距在点击确认前独立预览，仍以开始预览时的间距判断差异。
    const visible = config.spacingPreview
      ? { ...merged, spacing: snapshot.spacing }
      : merged

    if (isEqual(visible, snapshot)) return

    base = structuredClone(visible)
    config.replaceConfig(visible)
    set(mapSnapshotToState(visible))
  }
}

export async function loadOfflineDocument(
  set: StoreApi<ResumeState>['setState'],
  resumeId: string,
  assertCurrentRequest: () => void,
  preloadTemplate?: ResumeLoadOptions['preloadTemplate'],
  conflict?: OfflineDocumentConflict,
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

  const draft = conflict?.recover()
  const snapshot = draft?.snapshot ?? offlineResume.snapshot

  if (snapshot.templateBinding) preloadTemplate?.(snapshot.templateBinding)

  useResumeConfigStore.getState().hydrateFromSnapshot(snapshot)

  set({
    ...mapSnapshotToState(snapshot),
    saveOffline: createOfflineSave(
      set,
      resumeId,
      draft?.base ?? snapshot,
      conflict,
    ),
    isSyncing: false,
    pendingChanges: Boolean(conflict),
    syncError: conflict?.message ?? null,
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
