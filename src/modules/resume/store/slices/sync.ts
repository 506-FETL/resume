import { registerOfflineActivity } from '../offline-activity'
import type { StoreApi } from 'zustand'
import type { ResumeState } from '../form'
import cloneDeep from 'es-toolkit/compat/cloneDeep'
import { notifyWorkingDocumentPersisted } from '@/modules/resume/application/working-document-sync'
import { createResumeSaveQueue } from '@/modules/resume/application/save-queue'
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

  capturePersistRequest: () => (() => Promise<void>) | null
  flushPendingChanges: () => Promise<void>
  waitForResumePersist: (resumeId: string) => Promise<void>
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
  const queue = createResumeSaveQueue()

  registerOfflineActivity(
    (id) => get().currentResumeId === id || !!queue.current(id),
  )

  const capturePersistRequest = (): (() => Promise<void>) | null => {
    const state = get()
    const resumeId = state.currentResumeId

    if (!resumeId || !state.isInitialized || state.documentWriteFailed)
      return null

    const offline = state.mode === 'offline' || isOfflineResumeId(resumeId)
    const manager = state.docManager
    const handle = state.docHandle
    const saveOffline = state.saveOffline

    if (!offline && (!manager || !handle || !manager.canPersist())) return null

    const session = state.documentSessionId
    const revision = state.documentChangeRevision
    const sourceDoc = offline ? undefined : handle?.doc()

    if (!offline && !sourceDoc) throw new Error('简历文档尚未就绪，无法保存')

    // doc 的字段视图不可变，但 save() 会读取共享后端的新变化；排队前必须 clone。
    const doc = sourceDoc ? manager!.cloneDocument(sourceDoc) : undefined
    // 普通表单与外观也必须在切换前深拷贝。
    const snapshot = offline ? cloneDeep(getPersistedSnapshot(state)) : null

    const payload = offline
      ? null
      : cloneDeep(buildResumeConfigPayload(state, doc))

    const isCurrent = (current: ResumeState) =>
      current.currentResumeId === resumeId &&
      current.documentSessionId === session

    const persist = queue.capture(resumeId, async () => {
      set((current) => (isCurrent(current) ? { isSyncing: true } : {}))

      try {
        if (offline) {
          if (!saveOffline) throw new Error('本地简历尚未就绪，请重新打开')

          await saveOffline(
            snapshot!,
            revision,
            () => isCurrent(get()) && get().documentChangeRevision === revision,
          )
        } else {
          await manager!.saveToSupabase(handle!, { config: payload! }, doc)

          await notifyWorkingDocumentPersisted(
            resumeId,
            mapSourceToPersistedSnapshot(payload!),
          )
        }

        set((current) => {
          if (!isCurrent(current)) return {}

          if (current.documentWriteFailed) return { isSyncing: false }

          const stable = current.documentChangeRevision === revision

          return {
            isSyncing: false,
            pendingChanges: !stable,
            syncError: null,
            lastSyncTime: getTimestamp(),
            ...(stable
              ? {
                  appearanceDirty: false,
                  entryIdMigrationReady:
                    !offline && hasCompleteResumeEntryIds(doc!),
                }
              : {}),
          }
        })
      } catch (error) {
        set((current) =>
          isCurrent(current)
            ? {
                isSyncing: false,
                pendingChanges: true,
                syncError: error instanceof Error ? error.message : '同步失败',
              }
            : {},
        )

        throw error
      }
    })

    if (!offline) return persist

    return () => {
      const current = get()

      // 已经入队的保存可在卸载后完成，旧定时器不能再提交已被替代的草稿。
      if (!isCurrent(current) || current.documentChangeRevision !== revision)
        return Promise.resolve()

      return persist()
    }
  }

  return {
    ...syncDefaults,
    capturePersistRequest,

    flushPendingChanges: async () => {
      clearSyncTimers()

      const state = get()

      if (state.documentWriteFailed)
        throw new Error(state.syncError ?? '文档同步失败，请重新打开')

      const persist = state.pendingChanges ? capturePersistRequest() : null

      await (persist?.() ??
        (state.currentResumeId ? queue.current(state.currentResumeId) : null))

      // 切换等待期间仍可能输入；卸载已改变 session 时只保存捕获的旧快照。
      if (
        persist &&
        get().documentSessionId === state.documentSessionId &&
        get().pendingChanges
      )
        await get().flushPendingChanges()
    },

    waitForResumePersist: queue.waitForResumePersist,

    syncToSupabase: async () => {
      const session = get().documentSessionId

      try {
        do {
          const persist = capturePersistRequest()

          if (!persist) return

          await persist()
        } while (get().documentSessionId === session && get().pendingChanges)
      } catch {
        // capture request 已保留 pending/error；手动保存沿用状态检查接口。
      }
    },

    manualSync: async () => {
      clearSyncTimers()
      await get().syncToSupabase()
    },
  }
}
