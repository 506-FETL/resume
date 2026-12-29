import { backgroundFailure } from '@/lib/diagnostics'
import type {
  CreateTemplateResumeInput,
  TemplateCreationDraft,
  CreationProgress,
} from '@/modules/resume/creation/contracts/creation'
import { create } from 'zustand'
import {
  DraftChanged,
  openTemplateCreationDraft,
} from '@/modules/resume/creation/adapters/drafts'

interface TemplateCreationState {
  key: string | null
  ready: boolean
  draft: TemplateCreationDraft
  saveError: string | null
  load: (key: string) => Promise<void>
  patch: (
    patch: Partial<Pick<TemplateCreationDraft, 'displayName' | 'description'>>,
  ) => void
  setOperation: (
    operation: CreateTemplateResumeInput | undefined,
    progress?: CreationProgress,
  ) => Promise<void>
  persist: (release?: boolean) => Promise<void>
  discard: () => Promise<void>
}

const emptyDraft = (): TemplateCreationDraft => ({
  displayName: '示例简历',
  description: '',
})

let saveQueue = Promise.resolve()
let generation = 0
let revision = 0
let slot: Awaited<ReturnType<typeof openTemplateCreationDraft>> | undefined

export const useTemplateCreationDraftStore = create<TemplateCreationState>(
  (set, get) => ({
    key: null,
    ready: false,
    draft: emptyDraft(),
    saveError: null,
    load: async (key) => {
      const current = get()

      if (current.key === key && (current.ready || !current.saveError)) return

      const request = ++generation

      set({ key, ready: false, draft: emptyDraft(), saveError: null })

      try {
        await saveQueue

        const opened = await openTemplateCreationDraft(key)

        if (request === generation) {
          slot = opened
          set({ draft: opened.draft ?? emptyDraft(), ready: true })
        }
      } catch {
        if (request === generation)
          set({ saveError: '无法读取本设备的简历信息，请重新打开后重试。' })
      }
    },
    patch: (patch) => {
      if (!get().ready || get().draft.operation) return

      set({ draft: { ...get().draft, ...patch } })

      get().persist().catch(backgroundFailure.save)
    },
    setOperation: async (operation, progress) => {
      if (!get().ready) throw new Error('草稿尚未读取成功')

      if (operation) set({ draft: { ...get().draft, operation, progress } })

      await get().persist(!operation)
    },
    persist: (release = false) => {
      const { key, ready } = get()

      const draft = release
        ? { ...get().draft, operation: undefined, progress: undefined }
        : get().draft

      const request = generation
      const active = slot
      const edit = ++revision

      if (!key || !ready || !active)
        return Promise.reject(new Error('草稿尚未读取成功'))

      const pending = saveQueue.then(() => active.save(draft))

      saveQueue = pending.catch(backgroundFailure.save)

      return pending.then(
        () => {
          if (generation === request && revision === edit)
            set({ saveError: null, ...(release ? { draft } : {}) })
        },
        (cause: unknown) => {
          if (cause instanceof DraftChanged) {
            if (generation === request && revision === edit)
              set({ ready: false, saveError: cause.message })

            throw cause
          }

          if (generation === request && revision === edit)
            set({ saveError: '简历信息未能保存到本设备，请重试。' })

          throw new Error('简历信息保存失败，请重试')
        },
      )
    },
    discard: async () => {
      const { key, ready } = get()
      const request = generation
      const active = slot
      const edit = ++revision

      if (!key || !ready || !active) throw new Error('草稿尚未读取成功')

      const pending = saveQueue.then(() => active.save(null))

      saveQueue = pending.catch(backgroundFailure.save)

      try {
        await pending
      } catch (cause) {
        if (
          cause instanceof DraftChanged &&
          generation === request &&
          revision === edit
        )
          set({ ready: false, saveError: cause.message })

        throw cause
      }

      if (generation === request && revision === edit) {
        set({ draft: emptyDraft(), saveError: null })
      }
    },
  }),
)
