import type {
  AutomergeResumeDocument,
  DocumentManager,
} from '@/modules/resume/adapters/automerge'
import { loadDocumentManager } from '@/modules/resume/adapters/automerge/document/load-manager'
import { readAutomergeSnapshot } from '@/modules/resume/adapters/automerge/document/read-snapshot'
import { CollaborationDocumentLoadError } from '@/modules/resume/adapters/automerge/shared/types'
import { isOfflineResumeId } from '@/modules/resume/adapters/indexeddb'
import { ResumeNotFoundError } from '@/modules/resume/domain/identity'
import { takeCreatedResumeInitialization } from '@/modules/creation/application/initialization-handoff'
import {
  applyResumeEntryIdPatches,
  collectMissingResumeEntryIdPatches,
  hasCompleteResumeEntryIds,
} from '@/modules/resume/contracts/schema/entry-id'
import { getCurrentUser } from '@/modules/identity/adapters/supabase'
import useUserStore from '@/store/user'
import { toast } from 'sonner'
import type { StoreApi } from 'zustand'
import useResumeConfigStore from '../../config'
import type { ResumeState } from '../../form'
import {
  hasPersistedAppearance,
  mapSnapshotToState,
  mapSourceToPersistedSnapshot,
  mergeSnapshotAppearance,
} from '@/modules/resume/domain/snapshot'
import {
  getCloudAppearanceSource,
  scheduleOnlinePersist,
} from '../../helpers/sync-service'
import { documentDefaults, ResumeLoadSupersededError } from './defaults'
import { loadOfflineDocument } from './offline'
import { preloadTemplate } from './template'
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

      if (source.kind === 'collaboration' && isOfflineResumeId(resumeId))
        throw new CollaborationDocumentLoadError('离线简历不支持实时协作')

      const requestId = ++latestLoadRequestId
      let requestUserId: string | null = null
      let accountChanged = false

      const isCurrentRequest = () =>
        requestId === latestLoadRequestId &&
        !accountChanged &&
        (!requestUserId ||
          useUserStore.getState().currentUser?.id === requestUserId)

      const assertCurrentRequest = () => {
        if (!isCurrentRequest()) throw new ResumeLoadSupersededError()
      }

      // 切文档前先落盘；失败时保留旧文档和 pending/error，允许显式重试。
      await get().flushPendingChanges()
      assertCurrentRequest()
      await get().waitForResumePersist(resumeId)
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
        cleanupFns: [],
        currentResumeId: resumeId,
        documentDisplayName: null,
        documentParentResumeId: null,
        mode: isOfflineResumeId(resumeId) ? 'offline' : 'online',
        isInitialized: false,
        cloudAppearanceStatus:
          source.kind === 'collaboration' ? 'not_applicable' : 'error',
        entryIdMigrationReady: false,
        documentChangeRevision: 0,
        documentSessionId: get().documentSessionId + 1,
      })

      if (isOfflineResumeId(resumeId)) {
        return loadOfflineDocument(set, resumeId, assertCurrentRequest)
      }

      const user = await getCurrentUser()

      assertCurrentRequest()

      if (!user) {
        throw new Error('用户未登录')
      }

      requestUserId = user.id

      const unsubscribeUser = useUserStore.subscribe((current, previous) => {
        if (current.currentUser?.id !== previous.currentUser?.id)
          accountChanged = true
      })

      let manager: DocumentManager | null = null

      try {
        const createdInitialization =
          source.kind === 'owner'
            ? takeCreatedResumeInitialization(resumeId, user.id)
            : undefined

        // 两个只读请求并行；确认配置存在前不能导入、创建或保存文档。
        // 协作来源已经由 Edge 返回的 bootstrap 鉴权，不得再读 owner-only 外观数据或回退 owner 文档。
        const persistedSnapshotRequest =
          source.kind === 'owner'
            ? readAutomergeSnapshot(resumeId, user.id).then(
                (snapshot) => ({ status: 'fulfilled' as const, snapshot }),
                (error: unknown) => ({ status: 'rejected' as const, error }),
              )
            : null

        const managerModuleRequest = loadDocumentManager().then(
          (module) => ({ status: 'fulfilled' as const, module }),
          (error: unknown) => ({ status: 'rejected' as const, error }),
        )

        const initialCloudAppearanceResult =
          source.kind === 'owner'
            ? await getCloudAppearanceSource(resumeId)
            : null

        assertCurrentRequest()

        if (initialCloudAppearanceResult?.resumeExists === false)
          throw new ResumeNotFoundError()

        const persistedSnapshotResult = await persistedSnapshotRequest

        assertCurrentRequest()

        if (persistedSnapshotResult?.status === 'rejected')
          throw persistedSnapshotResult.error

        const managerModuleResult = await managerModuleRequest

        assertCurrentRequest()

        if (managerModuleResult.status === 'rejected')
          throw new Error('简历编辑组件加载失败，请重试', {
            cause: managerModuleResult.error,
          })

        manager = new managerModuleResult.module.DocumentManager(
          resumeId,
          user.id,
          { source },
        )

        const start = performance.now()

        const handle = await manager.initialize(
          persistedSnapshotResult?.snapshot,
          (binding) => {
            if (isCurrentRequest()) preloadTemplate(binding)
          },
          createdInitialization?.updatedAt ===
            initialCloudAppearanceResult?.updatedAt
            ? createdInitialization?.snapshot
            : undefined,
        )

        // 大快照的同步导入已占用一帧时，先让浏览器处理手势和绘制，再规范化旧文档。
        if (
          persistedSnapshotResult?.snapshot &&
          performance.now() - start >= 16
        )
          await new Promise<void>((resolve) => setTimeout(resolve, 0))

        assertCurrentRequest()

        const sourceDoc = handle.doc()
        let docSnapshot = mapSourceToPersistedSnapshot(sourceDoc)

        const entryIdPatches = collectMissingResumeEntryIdPatches(
          sourceDoc,
          docSnapshot,
        )

        if (entryIdPatches.length > 0) {
          manager.change((doc) => {
            applyResumeEntryIdPatches(doc, entryIdPatches)
          })

          docSnapshot = mapSourceToPersistedSnapshot(handle.doc())
        }

        const doc = handle.doc()

        const cloudAppearanceResult =
          source.kind === 'owner'
            ? (initialCloudAppearanceResult ??
              (await getCloudAppearanceSource(resumeId)))
            : null

        assertCurrentRequest()

        const cloudHasPersistedAppearance =
          cloudAppearanceResult?.status === 'present'

        const docHasPersistedAppearance = hasPersistedAppearance(doc)

        const snapshot =
          cloudHasPersistedAppearance && cloudAppearanceResult
            ? mergeSnapshotAppearance(
                docSnapshot,
                cloudAppearanceResult.appearance,
              )
            : docSnapshot

        const cloudAppearanceStatus =
          cloudAppearanceResult?.status ?? 'not_applicable'

        const changeHandler = ({
          doc,
        }: {
          doc: AutomergeResumeDocument | null
        }) => {
          // 新 load 等待旧文档落盘期间，旧文档仍是当前编辑目标。
          // 用实际 manager/handle 身份隔离回调，切换失败后旧文档也能继续编辑。
          if (
            !doc ||
            get().docManager !== manager ||
            get().docHandle !== handle
          )
            return

          const nextSnapshot = mapSourceToPersistedSnapshot(doc)
          const canPersist = manager?.canPersist() === true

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
            const persist = get().capturePersistRequest()

            if (persist) scheduleOnlinePersist(persist)
          }
        }

        handle.on('change', changeHandler)

        const offChange = () => handle.off('change', changeHandler)

        assertCurrentRequest()

        set({
          ...mapSnapshotToState(snapshot),
          docManager: manager,
          documentDisplayName: cloudAppearanceResult?.displayName ?? null,
          documentParentResumeId: cloudAppearanceResult?.parentResumeId ?? null,
          docHandle: handle,
          cleanupFns: [offChange],
          isSyncing: false,
          pendingChanges: false,
          syncError: null,
          mode: 'online',
          isInitialized: true,
          cloudAppearanceStatus,
          docHasPersistedAppearance,
          appearanceDirty: false,
          entryIdMigrationReady:
            entryIdPatches.length === 0 && hasCompleteResumeEntryIds(doc),
          documentChangeRevision: 0,
        })

        if (entryIdPatches.length > 0 && source.kind === 'owner') {
          await get().syncToSupabase()
          assertCurrentRequest()
        }

        return {
          snapshot,
          hasPersistedAppearance:
            cloudHasPersistedAppearance || docHasPersistedAppearance,
          cloudAppearanceStatus,
          mode: 'online',
        }
      } catch (error) {
        if (!isCurrentRequest()) {
          manager?.destroy()

          throw new ResumeLoadSupersededError()
        }

        manager?.destroy()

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
        unsubscribeUser()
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
        mode: null,
        currentResumeId: null,
        documentDisplayName: null,
        documentParentResumeId: null,
        isInitialized: false,
        cloudAppearanceStatus: 'not_applicable',
        docHasPersistedAppearance: false,
        appearanceDirty: false,
        entryIdMigrationReady: false,
        documentChangeRevision: 0,
        documentSessionId: get().documentSessionId + 1,
        isSyncing: false,
      })
    },
  }
}
