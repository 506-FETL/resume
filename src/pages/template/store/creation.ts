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
  persist: () => Promise<void>
  discard: () => Promise<void>
}

const emptyDraft = (): TemplateCreationDraft => ({
  displayName: '示例简历',
  description: '',
})

export const useTemplateCreationDraftStore = create<TemplateCreationState>(
  (set, get) => {
    let slot: Awaited<ReturnType<typeof openTemplateCreationDraft>> | undefined

    // 同一 IndexedDB 存储区的读写事务按提交顺序执行。
    async function save(next: TemplateCreationDraft | null) {
      const { ready, draft } = get()

      if (!ready || !slot) throw new Error('草稿尚未读取成功')

      try {
        await slot.save(next)
      } catch (cause) {
        const changed = cause instanceof DraftChanged

        if (get().draft === draft)
          set(
            changed
              ? { ready: false, saveError: cause.message }
              : { saveError: '简历信息未能保存到本设备，请重试。' },
          )

        throw changed ? cause : new Error('简历信息保存失败，请重试')
      }

      if (get().draft === draft)
        set({ draft: next ?? emptyDraft(), saveError: null })
    }

    return {
      key: null,
      ready: false,
      draft: emptyDraft(),
      saveError: null,
      load: async (key) => {
        const current = get()

        if (current.key === key && (current.ready || !current.saveError)) return

        set({ key, ready: false, draft: emptyDraft(), saveError: null })

        try {
          const opened = await openTemplateCreationDraft(key)

          if (get().key !== key) return

          slot = opened
          set({ draft: opened.draft ?? emptyDraft(), ready: true })
        } catch {
          if (get().key === key)
            set({ saveError: '无法读取本设备的简历信息，请重新打开后重试。' })
        }
      },
      patch: (patch) => {
        const { draft, ready } = get()

        if (ready && !draft.operation) set({ draft: { ...draft, ...patch } })
      },
      setOperation: (operation, progress) => {
        const draft = { ...get().draft, operation, progress }

        // 创建已经成功。即使清理进度也写不进磁盘，本页重试仍只需清理。
        if (progress?.phase === 'cleanup') set({ draft })

        return save(draft)
      },
      persist: () => save(get().draft),
      discard: () => save(null),
    }
  },
)
