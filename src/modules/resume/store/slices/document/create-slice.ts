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
import { FORM_DATA_KEYS } from '@/modules/resume/contracts/fields'
import { normalizeResumeSection } from '@/modules/resume/contracts/schema/normalize'
import { hasCompleteResumeEntryIds } from '@/modules/resume/contracts/schema/entry-id'
import { toast } from 'sonner'
import type { StoreApi } from 'zustand'
import type { DocHandleChangePayload } from '@automerge/automerge-repo'
import useResumeConfigStore from '@/modules/resume/store/config'
import type { ResumeState } from '@/modules/resume/store/form'
import {
  mapSnapshotToState,
  mapSourceToPersistedSnapshot,
} from '@/modules/resume/domain/snapshot'
import {
  getCloudAppearanceSource,
  isLocalResumeWrite,
  schedulePersist,
} from '@/modules/resume/store/helpers/sync-service'
import { documentDefaults, ResumeLoadSupersededError } from './defaults'
import { loadOfflineDocument } from './offline'
import type { DocumentSlice, ResumeLoadOptions } from './types'

type DocumentChange = DocHandleChangePayload<WorkingDocument>

function projectDocumentChange({ doc, patches }: DocumentChange) {
  const keys = new Set(patches?.map((patch) => patch.path[0]))

  keys.delete('_metadata')

  const sections = FORM_DATA_KEYS.filter((key) => keys.has(key))

  if (patches && sections.length === keys.size)
    return Object.fromEntries(
      sections.map((key) => [key, normalizeResumeSection(key, doc[key])]),
    )

  const snapshot = mapSourceToPersistedSnapshot(doc)

  useResumeConfigStore.getState().replaceConfig(snapshot)

  return mapSnapshotToState(snapshot)
}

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

      // 等待目标旧写入时，原文档仍可编辑。最后统一提交，失败则保留原会话。
      await get().flushPendingChanges()
      assertCurrentRequest()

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
            const changeHandler = (change: DocumentChange) => {
              const { doc } = change

              // 新 load 等待旧文档落盘期间，旧文档仍是当前编辑目标。
              // 用实际 manager/handle 身份隔离回调，切换失败后旧文档也能继续编辑。
              if (
                !doc ||
                isLocalResumeWrite(manager) ||
                get().docManager !== manager ||
                get().docHandle !== handle
              )
                return

              const previous = get()
              const updates = projectDocumentChange(change)
              const canPersist = manager.canPersist()

              set((prev) => ({
                ...updates,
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
                    if (previous[key] !== next[key])
                      notifyRichTextExternalWrite(
                        next.currentResumeId,
                        key,
                        previous[key],
                        next[key],
                      )
                }

                schedulePersist(get)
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
