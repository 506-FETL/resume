import type { StoreApi } from 'zustand'
import { backgroundFailure } from '@/lib/diagnostics'
import type {
  PersistableResumeState,
  PersistedResumeSnapshot,
} from '@/modules/resume/contracts/schema/persisted'
import type { ResumeState } from '../form'
import type { WorkingDocument as AutomergeResumeDocument } from '@/modules/resume/adapters/open-document'
import { hasPersistedAppearance } from '@/modules/resume/contracts/schema/config/appearance'
import type { CloudAppearance } from '@/modules/resume/application/open-document'
import { isResumeNotFoundError } from '@/modules/resume/contracts/identity'
import { readCloudResumeAppearance } from '@/modules/resume/adapters/supabase/cloud-reads'
import {
  getFormPayload,
  mapSourceToPersistedSnapshot,
} from '@/modules/resume/domain/snapshot'
import useResumeConfigStore from '../config'
import { SYNC_DELAY } from '@/modules/resume/store/persistence-settings'

let syncTimer: ReturnType<typeof setTimeout> | null = null

export function clearSyncTimers() {
  if (syncTimer) clearTimeout(syncTimer)

  syncTimer = null
}

export function schedulePersist(get: StoreApi<ResumeState>['getState']) {
  clearSyncTimers()

  syncTimer = setTimeout(() => {
    syncTimer = null

    get().flushPendingChanges('auto').catch(backgroundFailure.save)
  }, SYNC_DELAY)
}

export function ensureSection<T extends keyof AutomergeResumeDocument>(
  doc: AutomergeResumeDocument,
  key: T,
) {
  if (!doc[key]) {
    doc[key] = {} as AutomergeResumeDocument[T]
  }
}

// DocHandle.change 会同步通知当前表单。乐观更新已经应用过这次写入。
let localWriter: ResumeState['docManager'] = null

export function isLocalResumeWrite(manager: ResumeState['docManager']) {
  return localWriter === manager
}

export function applyResumeChange(
  set: StoreApi<ResumeState>['setState'],
  get: StoreApi<ResumeState>['getState'],
  stateUpdate: Partial<ResumeState>,
  docUpdate: (doc: AutomergeResumeDocument) => void,
  onDocumentError?: (error: unknown) => never,
) {
  set((prev) => ({
    ...stateUpdate,
    pendingChanges: true,
    syncError: prev.documentWriteFailed ? prev.syncError : null,
    documentChangeRevision: prev.documentChangeRevision + 1,
  }))

  const { docManager } = get()

  if (docManager) {
    try {
      localWriter = docManager
      docManager.change(docUpdate)
    } catch (error) {
      onDocumentError?.(error)

      set({
        syncError: '文档同步失败，请先复制未保存的内容再重新打开',
        documentWriteFailed: true,
      })

      return
    } finally {
      localWriter = null
    }
  }

  schedulePersist(get)
}

export async function getCloudAppearanceSource(
  resumeId: string,
): Promise<CloudAppearance> {
  try {
    const { display_name, updated_at, parent_resume_id, ...appearance } =
      await readCloudResumeAppearance(resumeId)

    return {
      appearance: hasPersistedAppearance(appearance) ? appearance : null,
      resumeExists: true,
      displayName: display_name,
      parentResumeId: parent_resume_id,
      updatedAt: updated_at,
    }
  } catch (error) {
    const missing = isResumeNotFoundError(error)

    if (!missing) backgroundFailure.request(error)

    return {
      appearance: null,
      resumeExists: missing ? false : null,
      displayName: null,
      parentResumeId: null,
      updatedAt: null,
    }
  }
}

export function getPersistedSnapshot(
  state: PersistableResumeState,
): PersistedResumeSnapshot {
  const { spacing, font, theme } = useResumeConfigStore.getState()

  return {
    ...getFormPayload(state),
    spacing,
    font,
    theme,
  }
}

export function buildResumeConfigPayload(
  source: AutomergeResumeDocument,
  hasCloudAppearance: boolean,
) {
  const snapshot = mapSourceToPersistedSnapshot(source)

  // 外观读取失败且文档也没有样式时，只保存正文，避免把默认值写到云端。
  const { templateBinding, spacing, font, theme, ...fields } = snapshot
  const payload = { ...fields, template_binding: templateBinding }

  if (!hasCloudAppearance && !hasPersistedAppearance(source)) return payload

  const config = useResumeConfigStore.getState()

  return {
    ...payload,
    spacing: config.spacing,
    font: config.font,
    theme: config.theme,
  }
}
