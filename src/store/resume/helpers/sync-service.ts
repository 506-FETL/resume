import type { StoreApi } from 'zustand'
import type { PersistableResumeState } from '@/modules/resume/contracts/fields'
import type { ResumeState } from '../form'
import type { AutomergeResumeDocument } from '@/modules/resume/adapters/automerge'
import type {
  PersistedResumeSnapshot,
  ResumeAppearancePatch,
} from '@/modules/resume/contracts/snapshot'
import { isOfflineResumeId } from '@/modules/resume/adapters/indexeddb'
import { isResumeNotFoundError } from '@/modules/resume/domain/identity'
import { getResumeById } from '@/modules/resume/adapters/supabase/get-by-id'
import {
  getFormPayload,
  hasPersistedAppearance,
  mapSourceToPersistedSnapshot,
  mergeSnapshotAppearance,
} from '@/modules/resume/domain/snapshot'
import useResumeConfigStore from '../config'
import {
  ONLINE_SYNC_DELAY,
  SYNC_DELAY,
} from '@/store/resume/persistence-settings'
import useCurrentResumeStore from '../current'

export type EditorMode = 'online' | 'offline' | null

export interface ResumeLoadResult {
  snapshot: PersistedResumeSnapshot
  hasPersistedAppearance: boolean
  cloudAppearanceStatus: 'present' | 'missing' | 'error' | 'not_applicable'
  mode: Exclude<EditorMode, null>
}

let syncTimer: ReturnType<typeof setTimeout> | null = null
let onlineSyncTimer: ReturnType<typeof setTimeout> | null = null

export function clearSyncTimers() {
  if (syncTimer) {
    clearTimeout(syncTimer)
    syncTimer = null
  }
  if (onlineSyncTimer) {
    clearTimeout(onlineSyncTimer)
    onlineSyncTimer = null
  }
}

export function scheduleOfflinePersist(flushFn: () => Promise<void>) {
  if (syncTimer) {
    clearTimeout(syncTimer)
  }

  syncTimer = setTimeout(() => {
    syncTimer = null

    flushFn().catch((error) =>
      console.warn('Offline resume persistence failed:', error),
    )
  }, SYNC_DELAY)
}

export function scheduleOnlinePersist(flushFn: () => Promise<void>) {
  if (onlineSyncTimer) {
    clearTimeout(onlineSyncTimer)
  }

  onlineSyncTimer = setTimeout(() => {
    onlineSyncTimer = null

    flushFn().catch((error) =>
      console.warn('Online resume persistence failed:', error),
    )
  }, ONLINE_SYNC_DELAY)
}

export function ensureSection<T extends keyof AutomergeResumeDocument>(
  doc: AutomergeResumeDocument,
  key: T,
) {
  if (!doc[key]) {
    doc[key] = {} as AutomergeResumeDocument[T]
  }
}

export function applyResumeChange(
  set: StoreApi<ResumeState>['setState'],
  get: StoreApi<ResumeState>['getState'],
  stateUpdate:
    | ((prev: ResumeState) => Partial<ResumeState>)
    | Partial<ResumeState>,
  docUpdate?: (doc: AutomergeResumeDocument) => void,
  onDocumentError?: (error: unknown) => never,
) {
  // 1. 应用本地状态更新 (Optimistic UI)
  set((prev: ResumeState) => {
    try {
      const updates =
        typeof stateUpdate === 'function' ? stateUpdate(prev) : stateUpdate

      return {
        ...updates,
        pendingChanges: true,
        syncError: null,
        documentChangeRevision: prev.documentChangeRevision + 1,
      }
    } catch (error) {
      console.error('State update failed:', error)

      return { syncError: '状态更新失败' }
    }
  })

  // set() 之后重新读取最新状态，避免使用过期快照
  const freshState = get()

  const resumeId =
    freshState.currentResumeId ?? useCurrentResumeStore.getState().resumeId

  // 2. 离线模式：触发延时保存
  if (
    !resumeId ||
    freshState.mode === 'offline' ||
    isOfflineResumeId(resumeId)
  ) {
    const persist = get().capturePersistRequest()

    if (persist) scheduleOfflinePersist(persist)

    return
  }

  // 3. 在线模式：更新 Automerge 文档
  if (docUpdate) {
    try {
      freshState.docManager?.change((doc) => {
        docUpdate(doc)
      })
    } catch (error) {
      console.error('Document update failed:', error)
      set({ syncError: '文档同步失败，请刷新重试' })
      onDocumentError?.(error)
    }
  }

  // 4. 在线模式：调度延时自动保存
  const persist = get().capturePersistRequest()

  if (persist) scheduleOnlinePersist(persist)
}

export async function getCloudAppearanceSource(resumeId: string): Promise<{
  status: 'present' | 'missing' | 'error'
  appearance: ResumeAppearancePatch | null
  resumeExists: boolean | null
  displayName: string | null
  parentResumeId: string | null
  updatedAt: string | null
}> {
  try {
    const { display_name, updated_at, parent_resume_id, ...appearance } =
      await getResumeById<
        ResumeAppearancePatch & {
          parent_resume_id: string | null
          display_name: string | null
          updated_at: string | null
        }
      >(resumeId, 'spacing,font,theme,display_name,updated_at,parent_resume_id')

    return {
      status: hasPersistedAppearance(appearance) ? 'present' : 'missing',
      appearance,
      resumeExists: true,
      displayName: display_name,
      parentResumeId: parent_resume_id,
      updatedAt: updated_at,
    }
  } catch (error) {
    if (!isResumeNotFoundError(error))
      console.warn('Failed to read cloud appearance snapshot:', error)

    return {
      status: 'error',
      appearance: null,
      resumeExists: isResumeNotFoundError(error) ? false : null,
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

export function shouldPersistAppearance(
  state: Pick<
    ResumeState,
    'docHasPersistedAppearance' | 'appearanceDirty' | 'cloudAppearanceStatus'
  >,
  source: Partial<AutomergeResumeDocument> | null | undefined,
) {
  return (
    hasPersistedAppearance(source) ||
    state.docHasPersistedAppearance ||
    state.appearanceDirty ||
    state.cloudAppearanceStatus === 'present' ||
    state.cloudAppearanceStatus === 'missing'
  )
}

export function buildResumeConfigPayload(
  state: PersistableResumeState &
    Pick<
      ResumeState,
      'docHasPersistedAppearance' | 'appearanceDirty' | 'cloudAppearanceStatus'
    >,
  source?: Partial<AutomergeResumeDocument> | null,
) {
  const baseSnapshot = source
    ? mapSourceToPersistedSnapshot(source)
    : getPersistedSnapshot(state)

  const snapshot = shouldPersistAppearance(state, source)
    ? mergeSnapshotAppearance(baseSnapshot, useResumeConfigStore.getState())
    : baseSnapshot

  const { templateBinding, ...payload } = snapshot

  if (shouldPersistAppearance(state, source)) {
    return {
      ...payload,
      template_binding: templateBinding,
    }
  }

  const { spacing, font, theme, ...payloadWithoutAppearance } = payload

  return {
    ...payloadWithoutAppearance,
    template_binding: templateBinding,
  }
}
