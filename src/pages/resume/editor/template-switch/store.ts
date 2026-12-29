import { create } from 'zustand'
import { shallow } from 'zustand/shallow'
import {
  resolveResumeTemplateBinding,
  type ResumeTemplateBinding,
} from '@/modules/resume/contracts/schema/template-binding'
import useResumeStore from '@/modules/resume/store/form'
import { useResumeReviewStore } from '../review-store'
import type { TemplateSwitchState } from './types'
import { sameTemplateBinding } from './utils'

function currentSession() {
  const live = useResumeStore.getState()

  if (
    !live.isInitialized ||
    !live.currentResumeId ||
    useResumeReviewStore.getState().active
  )
    return null

  return [live.currentResumeId, live.documentSessionId, live.mode].join('/')
}

function applyBinding(binding: ResumeTemplateBinding, session: string) {
  try {
    useResumeStore.getState().setTemplateBinding(binding)

    return (
      currentSession() === session &&
      sameTemplateBinding(useResumeStore.getState().templateBinding, binding)
    )
  } catch {
    return false
  }
}

const closed = {
  open: false,
  selectedBinding: null,
  openedWith: null,
  conflictBinding: null,
}

export const useTemplateSwitchStore = create<TemplateSwitchState>(
  (set, get) => ({
    ...closed,
    sessionKey: null,
    origin: 'toolbar',
    undoRecord: null,
    synchronizeSession() {
      const sessionKey = currentSession()
      const { open, openedWith, undoRecord, conflictBinding } = get()

      if (sessionKey !== get().sessionKey) {
        set({ ...closed, sessionKey, undoRecord: null })

        return
      }

      const binding = useResumeStore.getState().templateBinding

      if (undoRecord && !sameTemplateBinding(undoRecord.applied, binding))
        set({ undoRecord: null })
      if (!open) return

      const conflict =
        binding && !sameTemplateBinding(openedWith, binding) ? binding : null

      if (!sameTemplateBinding(conflict, conflictBinding))
        set({ conflictBinding: conflict })
    },
    openDialog(origin = 'toolbar') {
      get().synchronizeSession()

      const binding = useResumeStore.getState().templateBinding

      if (!get().sessionKey || !binding) return false

      set({
        open: true,
        origin,
        openedWith: binding,
        selectedBinding: binding,
        conflictBinding: null,
      })

      return true
    },
    closeDialog: () => set(closed),
    selectTemplate(binding) {
      if (get().open)
        set({ selectedBinding: resolveResumeTemplateBinding(binding) })
    },
    applyTemplate({ binding, snapshot }) {
      get().synchronizeSession()

      const { sessionKey, selectedBinding, open } = get()
      const live = useResumeStore.getState()

      if (
        !open ||
        !sessionKey ||
        !sameTemplateBinding(selectedBinding, binding) ||
        sameTemplateBinding(live.templateBinding, binding)
      )
        return false

      // 表单与外观按不可变引用更新。外部换模板不影响已预览的正文。
      if (
        !shallow(
          { ...snapshot, templateBinding: undefined },
          { ...live.getPersistedSnapshot(), templateBinding: undefined },
        )
      )
        return false

      const previous = resolveResumeTemplateBinding(live.templateBinding)
      const applied = resolveResumeTemplateBinding(binding)

      if (!applyBinding(applied, sessionKey)) return false

      set({ ...closed, undoRecord: { previous, applied } })

      return true
    },
    undoTemplate(record = get().undoRecord) {
      get().synchronizeSession()

      const { sessionKey, undoRecord } = get()

      if (
        !record ||
        record !== undoRecord ||
        !sessionKey ||
        !applyBinding(record.previous, sessionKey)
      )
        return false

      set({ undoRecord: null })

      return true
    },
  }),
)
