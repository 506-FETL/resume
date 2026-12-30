import { registerOfflineActivity } from '../offline-activity'
import type { StoreApi } from 'zustand'
import type { ResumeState } from '../form'
import { notifyWorkingDocumentPersisted } from '@/modules/resume/application/working-document-sync'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import { hasCompleteResumeEntryIds } from '@/modules/resume/contracts/schema/entry-id'
import { getTimestamp } from '@/utils/date'
import { mapSourceToPersistedSnapshot } from '@/modules/resume/domain/snapshot'
import {
  buildResumeConfigPayload,
  clearSyncTimers,
  getPersistedSnapshot,
} from '../helpers/sync-service'

export interface SyncSlice {
  isSyncing: boolean
  lastSyncTime: number | null
  syncError: string | null
  pendingChanges: boolean

  flushPendingChanges: (mode?: 'auto' | 'leave') => Promise<void>
  syncToSupabase: () => Promise<void>
  manualSync: () => Promise<void>
}

export const syncDefaults: Pick<
  SyncSlice,
  'isSyncing' | 'lastSyncTime' | 'syncError' | 'pendingChanges'
> = {
  isSyncing: false,
  lastSyncTime: null,
  syncError: null,
  pendingChanges: false,
}

export function createSyncSlice(
  set: StoreApi<ResumeState>['setState'],
  get: StoreApi<ResumeState>['getState'],
): SyncSlice {
  let saving: { id: string; revision: number; task: Promise<void> } | undefined

  registerOfflineActivity(
    (id) => get().currentResumeId === id || saving?.id === id,
  )

  async function persist(
    state: ResumeState,
    id: string,
    previous?: Promise<void>,
  ) {
    const {
      docManager: manager,
      docHandle: handle,
      saveOffline,
      documentChangeRevision: revision,
      documentSessionId: session,
    } = state

    set({ isSyncing: true })

    try {
      let ready = false

      if (isOfflineResumeId(id)) {
        if (!saveOffline) throw new Error('本地简历尚未就绪，请重新打开')

        const snapshot = getPersistedSnapshot(state)

        if (previous) await previous.catch(() => undefined)

        await saveOffline(snapshot)
      } else {
        const source = handle?.doc()

        if (!source || !manager || !handle)
          throw new Error('简历文档尚未就绪，无法保存')

        // 常规保存同步序列化。仅卸载时还有旧请求，需在销毁编辑器前固定最后一稿。
        const doc = previous ? manager.cloneDocument(source) : source
        const payload = buildResumeConfigPayload(state, doc)

        ready = hasCompleteResumeEntryIds(doc)

        if (previous) await previous.catch(() => undefined)

        await manager.saveToSupabase(handle, { config: payload }, doc)

        await notifyWorkingDocumentPersisted(
          id,
          mapSourceToPersistedSnapshot(payload),
        )
      }

      const current = get()

      if (current.documentSessionId !== session) return
      if (current.documentWriteFailed) {
        set({ isSyncing: false })

        return
      }

      const stable = current.documentChangeRevision === revision

      set({
        isSyncing: false,
        pendingChanges: !stable,
        syncError: null,
        lastSyncTime: getTimestamp(),
        ...(stable
          ? { appearanceDirty: false, entryIdMigrationReady: ready }
          : {}),
      })
    } catch (error) {
      if (get().documentSessionId === session)
        set({
          isSyncing: false,
          pendingChanges: true,
          syncError: error instanceof Error ? error.message : '同步失败',
        })

      throw error
    }
  }

  async function flushPendingChanges(mode?: 'auto' | 'leave' | 'force') {
    const session = get().documentSessionId

    do {
      const state = get()
      const id = state.currentResumeId

      if (!id || !state.isInitialized) return saving?.task
      if (state.documentWriteFailed)
        throw new Error(state.syncError ?? '文档同步失败，请重新打开')
      if (!isOfflineResumeId(id) && !state.docManager?.canPersist()) return

      const revision = state.documentChangeRevision

      if (saving) {
        if (saving.revision === revision) {
          await saving.task

          if (mode === 'auto' || mode === 'leave') return

          continue
        }
        if (mode !== 'leave') {
          await saving.task.catch(() => undefined)

          if (mode === 'auto' && get().documentChangeRevision !== revision)
            return

          continue
        }
      }
      if (!state.pendingChanges && mode !== 'force') return

      clearSyncTimers()

      const task = persist(state, id, saving?.task)

      saving = { id, revision, task }

      try {
        await task
      } finally {
        if (saving?.task === task) saving = undefined
      }

      if (mode === 'auto' || mode === 'leave') return
    } while (get().documentSessionId === session && get().pendingChanges)
  }

  async function sync(force: boolean) {
    try {
      await flushPendingChanges(force ? 'force' : undefined)
    } catch {
      // 手动保存和协作入口从 store 读取未保存状态与错误。
    }
  }

  return {
    ...syncDefaults,
    flushPendingChanges,
    syncToSupabase: () => sync(true),
    manualSync: () => sync(false),
  }
}
