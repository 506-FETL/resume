import { registerOfflineActivity } from '../offline-activity'
import type { StoreApi } from 'zustand'
import type { ResumeState } from '../form'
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
  flushPendingChanges: (mode?: 'auto') => Promise<void>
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
    const snapshot = offline ? getPersistedSnapshot(state) : null

    const payload = offline ? null : buildResumeConfigPayload(state, doc)

    const isCurrent = (current: ResumeState) =>
      current.currentResumeId === resumeId &&
      current.documentSessionId === session

    return queue.capture(resumeId, async () => {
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
  }

  let saving:
    | { session: number; revision: number; task: Promise<void> }
    | undefined

  async function flushPendingChanges(mode?: 'auto' | 'force') {
    const session = get().documentSessionId

    // 慢网时等在途写入结束再取快照。期间有新输入，由它自己的防抖接手。
    if (mode === 'auto' && saving?.session === session) {
      const revision = get().documentChangeRevision

      if (revision === saving.revision) return saving.task

      // 前一稿的失败已写回 store，不能阻止新稿保存。
      await saving.task.catch(() => undefined)

      if (
        session !== get().documentSessionId ||
        revision !== get().documentChangeRevision
      )
        return
    }

    // 保存中仍能输入。只在确有新修改时继续提交，切换会话后立即停止。
    do {
      clearSyncTimers()

      const state = get()

      if (state.documentWriteFailed)
        throw new Error(state.syncError ?? '文档同步失败，请重新打开')

      const revision = state.documentChangeRevision

      if (saving?.session === session && saving.revision === revision) {
        await saving.task
        continue
      }

      const persist =
        mode === 'force' || state.pendingChanges
          ? capturePersistRequest()
          : null

      if (!persist) {
        if (state.currentResumeId) await queue.current(state.currentResumeId)

        return
      }

      const task = persist()

      saving = { session, revision, task }

      try {
        await task
      } finally {
        if (saving?.task === task) saving = undefined
      }
    } while (
      mode !== 'auto' &&
      get().documentSessionId === session &&
      get().pendingChanges
    )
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
    capturePersistRequest,
    flushPendingChanges,
    waitForResumePersist: queue.waitForResumePersist,
    syncToSupabase: () => sync(true),
    manualSync: () => sync(false),
  }
}
