import { create } from 'zustand'
import type { ResumeTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'
import useResumeStore from '@/modules/resume/store/form'
import { useResumeReviewStore } from '../review-store'
import { sameTemplateBinding } from './utils'

type Origin = 'toolbar' | 'layout'

type Undo = {
  previous: ResumeTemplateBinding
  applied: ResumeTemplateBinding
  session: number
}

// 两个入口共享弹窗位置和一次撤销。候选模板只在弹窗内存在。
interface Picker {
  open: Origin | false
  undoRecord: Undo | null
  openDialog: (origin?: Origin) => boolean
  closeDialog: () => void
  applyTemplate: (binding: ResumeTemplateBinding) => boolean
  undoTemplate: (record?: Undo | null) => boolean
}

function write(binding: ResumeTemplateBinding) {
  try {
    useResumeStore.getState().setTemplateBinding(binding)

    return sameTemplateBinding(
      useResumeStore.getState().templateBinding,
      binding,
    )
  } catch {
    return false
  }
}

export const useTemplateSwitchStore = create<Picker>((set, get) => ({
  open: false,
  undoRecord: null,
  openDialog(origin = 'toolbar') {
    if (
      !useResumeStore.getState().isInitialized ||
      useResumeReviewStore.getState().active
    )
      return false

    set({ open: origin })

    return true
  },
  closeDialog: () => set({ open: false }),
  applyTemplate(applied) {
    const { templateBinding: previous, documentSessionId: session } =
      useResumeStore.getState()

    if (
      !get().open ||
      !previous ||
      sameTemplateBinding(previous, applied) ||
      !write(applied)
    )
      return false

    set({ open: false, undoRecord: { previous, applied, session } })

    return true
  },
  undoTemplate(record = get().undoRecord) {
    const { documentSessionId, templateBinding } = useResumeStore.getState()

    if (
      !record ||
      record !== get().undoRecord ||
      record.session !== documentSessionId ||
      useResumeReviewStore.getState().active ||
      !sameTemplateBinding(record.applied, templateBinding) ||
      !write(record.previous)
    )
      return false

    set({ undoRecord: null })

    return true
  },
}))

export function useTemplateUndo() {
  const undo = useTemplateSwitchStore((s) => s.undoRecord)
  const binding = useResumeStore((s) => s.templateBinding)

  return undo && sameTemplateBinding(binding, undo.applied) ? undo : null
}
