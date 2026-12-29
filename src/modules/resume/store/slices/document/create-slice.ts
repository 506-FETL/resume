import { notifyRichTextExternalWrite } from '../../rich-text-hook'
import { RICH_TEXT_FIELDS } from '@/modules/resume/application/document/classify-leaf'
import { currentRichTextSession } from '@/modules/resume/application/document/rich-text-session'
import { resolveTemplateBinding } from '@/modules/template/application/lazy-defaults'
import {
  assertDocumentSource,
  openCloudDocument,
  watchDocumentOwner,
  type WorkingDocument,
} from '@/modules/resume/adapters/open-document'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import { OfflineDocumentConflict } from '@/modules/resume/domain/offline-document'
import { hasCompleteResumeEntryIds } from '@/modules/resume/contracts/schema/entry-id'
import { toast } from 'sonner'
import type { StoreApi } from 'zustand'
import useResumeConfigStore from '@/modules/resume/store/config'
import type { ResumeState } from '@/modules/resume/store/form'
import {
  mapSnapshotToState,
  mapSourceToPersistedSnapshot,
} from '@/modules/resume/domain/snapshot'
import {
  getCloudAppearanceSource,
  scheduleOnlinePersist,
} from '@/modules/resume/store/helpers/sync-service'
import { documentDefaults, ResumeLoadSupersededError } from './defaults'
import { loadOfflineDocument } from './offline'
import type { DocumentSlice, ResumeLoadOptions } from './types'

export function createDocumentSlice(
  set: StoreApi<ResumeState>['setState'],
  get: StoreApi<ResumeState>['getState'],
): DocumentSlice {
  let latestLoadRequestId = 0

  return {
    ...documentDefaults,

    loadResumeData: async (resumeId: string, options?: ResumeLoadOptions) => {
      const source = options?.source ?? { kind: 'owner' }

      assertDocumentSource(resumeId, source)

      const requestId = ++latestLoadRequestId
      let owner: Awaited<ReturnType<typeof watchDocumentOwner>> | undefined

      const isCurrentRequest = () =>
        requestId === latestLoadRequestId && (!owner || owner.isCurrent())

      const assertCurrentRequest = () => {
        if (!isCurrentRequest()) throw new ResumeLoadSupersededError()
      }

      // 切文档前先落盘；失败时保留旧文档和 pending/error，允许显式重试。
      await get().flushPendingChanges()
      assertCurrentRequest()

      let conflict: OfflineDocumentConflict | undefined

      try {
        await get().waitForResumePersist(resumeId)
      } catch (error) {
        if (
          !isOfflineResumeId(resumeId) ||
          !(error instanceof OfflineDocumentConflict)
        )
          throw error

        conflict = error
      }

      assertCurrentRequest()

      // 等待目标旧保存期间，源文档仍会接收协作变更。最后一次稳定 flush
      // 必须紧邻销毁；await 返回的微任务间隙若又产生变更，则继续落盘。
      let hasPendingPersistableChanges: boolean

      do {
        await get().flushPendingChanges()
        assertCurrentRequest()

        const current = get()

        hasPendingPersistableChanges =
          current.isInitialized &&
          current.pendingChanges &&
          (current.mode === 'offline' ||
            current.docManager?.canPersist() === true)
      } while (hasPendingPersistableChanges)

      const { docManager, cleanupFns } = get()

      if (cleanupFns.length > 0) {
        cleanupFns.forEach((fn) => fn())
      }
      if (docManager) {
        docManager.destroy()
      }

      set({
        isSyncing: true,
        syncError: null,
        pendingChanges: false,
        docManager: null,
        docHandle: null,
        saveOffline: null,
        cleanupFns: [],
        currentResumeId: resumeId,
        documentDisplayName: null,
        documentUpdatedAt: null,
        documentParentResumeId: null,
        mode: isOfflineResumeId(resumeId) ? 'offline' : 'online',
        isInitialized: false,
        cloudAppearanceStatus:
          source.kind === 'collaboration' ? 'not_applicable' : 'error',
        entryIdMigrationReady: false,
        documentChangeRevision: 0,
        documentWriteFailed: false,
        documentSessionId: get().documentSessionId + 1,
      })

      if (isOfflineResumeId(resumeId)) {
        return loadOfflineDocument(
          set,
          resumeId,
          assertCurrentRequest,
          options?.preloadTemplate,
          conflict,
        )
      }

      owner = await watchDocumentOwner(assertCurrentRequest)

      try {
        return await openCloudDocument({
          id: resumeId,
          owner: owner.id,
          source,
          resolveBinding: resolveTemplateBinding,
          readAppearance: getCloudAppearanceSource,
          assertCurrent: assertCurrentRequest,
          preloadTemplate(binding) {
            if (isCurrentRequest()) options?.preloadTemplate?.(binding)
          },
          save: () => get().syncToSupabase(),
          attach({ manager, handle }, view) {
            const changeHandler = ({
              doc,
            }: {
              doc: WorkingDocument | null
            }) => {
              // 新 load 等待旧文档落盘期间，旧文档仍是当前编辑目标。
              // 用实际 manager/handle 身份隔离回调，切换失败后旧文档也能继续编辑。
              if (
                !doc ||
                get().docManager !== manager ||
                get().docHandle !== handle
              )
                return

              const previous = get()
              const nextSnapshot = mapSourceToPersistedSnapshot(doc)
              const canPersist = manager.canPersist() === true

              // 合并后的 Automerge 文档是 owner 与 guest 的共同外观真源。
              // replaceConfig 仅更新本地 store，不会触发反向写入。
              useResumeConfigStore.getState().replaceConfig(nextSnapshot)

              set((prev) => ({
                ...prev,
                ...mapSnapshotToState(nextSnapshot),
                isInitialized: true,
                pendingChanges: canPersist ? true : prev.pendingChanges,
                documentChangeRevision: canPersist
                  ? prev.documentChangeRevision + 1
                  : prev.documentChangeRevision,
                entryIdMigrationReady:
                  prev.entryIdMigrationReady && hasCompleteResumeEntryIds(doc),
              }))

              if (canPersist) {
                const next = get()

                if (currentRichTextSession(next.currentResumeId)) {
                  for (const key of Object.keys(
                    RICH_TEXT_FIELDS,
                  ) as (keyof typeof RICH_TEXT_FIELDS)[])
                    notifyRichTextExternalWrite(
                      next.currentResumeId,
                      key,
                      previous[key],
                      next[key],
                    )
                }

                const persist = next.capturePersistRequest()

                if (persist) scheduleOnlinePersist(persist)
              }
            }

            handle.on('change', changeHandler)

            const offChange = () => handle.off('change', changeHandler)

            assertCurrentRequest()

            set({
              ...mapSnapshotToState(view.snapshot),
              docManager: manager,
              documentDisplayName: view.documentDisplayName,
              documentUpdatedAt: view.documentUpdatedAt,
              documentParentResumeId: view.documentParentResumeId,
              docHandle: handle,
              cleanupFns: [offChange],
              isSyncing: false,
              pendingChanges: false,
              syncError: null,
              mode: 'online',
              isInitialized: true,
              cloudAppearanceStatus: view.cloudAppearanceStatus,
              docHasPersistedAppearance: view.docHasPersistedAppearance,
              appearanceDirty: false,
              entryIdMigrationReady: view.entryIdMigrationReady,
              documentChangeRevision: 0,
              documentWriteFailed: false,
            })
          },
        })
      } catch (error) {
        assertCurrentRequest()

        set({
          isSyncing: false,
          syncError: error instanceof Error ? error.message : '初始化失败',
          mode: 'online',
          cloudAppearanceStatus:
            source.kind === 'collaboration' ? 'not_applicable' : 'error',
          entryIdMigrationReady: false,
        })

        throw error
      } finally {
        owner.stop()
      }
    },

    cleanup: () => {
      latestLoadRequestId += 1

      get()
        .flushPendingChanges()
        .catch((error) =>
          toast.error(
            `离开前保存失败：${error instanceof Error ? error.message : '同步失败'}`,
          ),
        )

      const { cleanupFns, docManager } = get()

      cleanupFns.forEach((fn) => fn())
      docManager?.destroy()

      set({
        cleanupFns: [],
        docManager: null,
        docHandle: null,
        saveOffline: null,
        mode: null,
        currentResumeId: null,
        documentDisplayName: null,
        documentUpdatedAt: null,
        documentParentResumeId: null,
        isInitialized: false,
        cloudAppearanceStatus: 'not_applicable',
        docHasPersistedAppearance: false,
        appearanceDirty: false,
        entryIdMigrationReady: false,
        documentChangeRevision: 0,
        documentWriteFailed: false,
        documentSessionId: get().documentSessionId + 1,
        isSyncing: false,
      })
    },
  }
}
