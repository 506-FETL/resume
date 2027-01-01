import { debounce } from 'es-toolkit/function'
import { backgroundFailure } from '@/lib/diagnostics'
import type { ImportDraft } from '@/modules/resume/creation/contracts/drafts'
import type { CreationStep } from './types'
import { create } from 'zustand'
import { loadImportDraft, saveImportDraft } from './adapters/drafts'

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
  persist: (patch?: Partial<ImportDraft>) => Promise<void>
  discard: () => Promise<void>
}

const saveSoon = debounce(() => {
  useCreationDraftStore.getState().persist().catch(backgroundFailure.save)
}, 250)

export const flushDraft = saveSoon.flush

function editDraft(before: ImportDraft, patch: Partial<ImportDraft>) {
  return {
    ...before,
    operationId: undefined,
    ...patch,
    updatedAt: new Date().toISOString(),
  }
}

export const useCreationDraftStore = create<CreationDraftState>((set, get) => ({
  step: 'choose',
  setStep: (step) => set({ step }),
  scope: null,
  ready: false,
  draft: emptyDraft(),
  loadError: null,
  saveError: null,
  saving: false,
  async load(scope) {
    if (get().scope === scope && get().ready) return

    flushDraft()

    set({
      scope,
      ready: false,
      draft: emptyDraft(),
      loadError: null,
      saveError: null,
      saving: false,
    })

    try {
      const saved = await loadImportDraft(scope)

      if (get().scope === scope)
        set({ draft: saved ?? emptyDraft(), ready: true })
    } catch {
      if (get().scope === scope) set({ loadError: '无法读取本地草稿。' })
    }
  },
  patch(patch) {
    const { ready, draft } = get()

    if (!ready) return

    set({ draft: editDraft(draft, patch), saving: true })
    saveSoon()
  },
  async persist(patch) {
    const { scope, ready, draft: before } = get()

    if (!scope || !ready) throw new Error('草稿尚未读取成功')

    saveSoon.cancel()

    const draft = patch ? editDraft(before, patch) : before

    set({ draft, saving: true })

    try {
      await saveImportDraft(scope, draft)

      if (get().draft === draft) set({ saving: false, saveError: null })
    } catch {
      if (get().draft === draft)
        set({
          saving: false,
          saveError: '草稿尚未保存到本地，请重试或先复制原文。',
        })

      throw new Error('草稿保存失败，请重试')
    }
  },
  async discard() {
    const { scope, ready } = get()

    if (!scope || !ready) throw new Error('草稿尚未读取成功')

    saveSoon.cancel()

    try {
      await saveImportDraft(scope, null)

      if (get().scope === scope)
        set({
          draft: emptyDraft(),
          step: 'choose',
          saving: false,
          saveError: null,
        })
    } catch {
      if (get().scope === scope) set({ saveError: '草稿未能清除，请重试' })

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
