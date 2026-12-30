import { backgroundFailure } from '@/lib/diagnostics'
import type { ImportDraft } from '@/modules/resume/creation/contracts/drafts'
import type { CreationStep } from './types'
import { create } from 'zustand'
import {
  DraftChanged,
  openImportDraft,
  type DraftPreparation,
} from '@/modules/resume/creation/adapters/drafts'

interface CreationDraftState {
  step: CreationStep
  setStep: (step: CreationStep) => void
  scope: string | null
  ready: boolean
  draft: ImportDraft
  loadError: string | null
  saveError: string | null
  saving: boolean
  load: (scope: string) => Promise<void>
  patch: (patch: Partial<ImportDraft>) => void
  persist: (
    patch?: Partial<ImportDraft>,
    preparation?: DraftPreparation,
  ) => Promise<void>
  discard: () => Promise<void>
}

let saveQueue = Promise.resolve()
let slot: Awaited<ReturnType<typeof openImportDraft>> | undefined
let loadVersion = 0
let editVersion = 0

export const useCreationDraftStore = create<CreationDraftState>((set, get) => ({
  step: 'choose',
  setStep: (step) => set({ step }),
  scope: null,
  ready: false,
  draft: emptyDraft(),
  loadError: null,
  saveError: null,
  saving: false,
  load: async (scope) => {
    if (get().scope === scope && get().ready) return

    const version = ++loadVersion

    editVersion += 1

    set({
      scope,
      ready: false,
      draft: emptyDraft(),
      loadError: null,
      saveError: null,
      saving: false,
    })

    try {
      await saveQueue

      const opened = await openImportDraft(scope)

      if (version !== loadVersion) return

      slot = opened

      const { draft } = opened

      set({
        draft: draft
          ? {
              ...draft,
              displayName:
                draft.displayName ?? draft.creation?.displayName ?? '',
              description:
                draft.description ?? draft.creation?.description ?? '',
              creation: draft.creation
                ? {
                    ...draft.creation,
                    description: draft.creation.description ?? '',
                  }
                : undefined,
            }
          : emptyDraft(),
        ready: true,
      })
    } catch {
      if (version === loadVersion) set({ loadError: '无法读取本地草稿。' })
    }
  },
  patch: (patch) => {
    if (get().draft.creation) return

    get().persist(patch).catch(backgroundFailure.save)
  },
  persist: (patch, preparation) => {
    const { scope, ready } = get()
    const active = slot

    if (!scope || !ready || !active)
      return Promise.reject(new Error('草稿尚未读取成功'))

    const draft = patch
      ? { ...get().draft, ...patch, updatedAt: new Date().toISOString() }
      : get().draft

    // 提交和退出操作只在本地事务成功后切换，普通输入立即显示。
    const waitForSave = preparation || (get().draft.creation && !draft.creation)

    if (patch && !waitForSave) set({ draft })

    const version = ++editVersion

    set({ saving: true })

    const pending = saveQueue.then(() => active.save(draft, preparation))

    saveQueue = pending.catch(backgroundFailure.save)

    return pending.then(
      () => {
        if (get().scope === scope && version === editVersion)
          set({
            saving: false,
            saveError: null,
            ...(waitForSave ? { draft } : {}),
          })
      },
      (cause: unknown) => {
        if (cause instanceof DraftChanged) {
          if (get().scope === scope && version === editVersion)
            set({ saving: false, ready: false, loadError: cause.message })

          throw cause
        }

        if (get().scope === scope && version === editVersion)
          set({
            saving: false,
            saveError: '草稿尚未保存到本地，请重试或先复制原文。',
          })

        throw new Error('草稿保存失败，请重试')
      },
    )
  },
  discard: async () => {
    const { scope, ready } = get()
    const active = slot

    if (!scope || !ready || !active) throw new Error('草稿尚未读取成功')

    const version = ++editVersion

    set({ saving: true })

    const pending = saveQueue.then(() => active.save(null))

    saveQueue = pending.catch(backgroundFailure.save)

    try {
      await pending

      if (get().scope === scope && version === editVersion)
        set({
          draft: emptyDraft(),
          step: 'choose',
          saving: false,
          saveError: null,
        })
    } catch (cause) {
      if (cause instanceof DraftChanged) {
        if (get().scope === scope && version === editVersion)
          set({ saving: false, ready: false, loadError: cause.message })

        throw cause
      }

      if (get().scope === scope && version === editVersion)
        set({ saving: false, saveError: '草稿未能清除，请重试' })

      throw new Error('草稿未能清除，请重试')
    }
  },
}))

function emptyDraft(): ImportDraft {
  return {
    displayName: '',
    description: '',
    sourceText: '',
    sourceName: '粘贴内容',
    content: null,
    unassignedText: '',
    warnings: [],
    profile: 'graduate',
    updatedAt: new Date().toISOString(),
  }
}
