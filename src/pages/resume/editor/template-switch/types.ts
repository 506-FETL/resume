import type { ResumeTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'

export interface TemplateSwitchUndoRecord {
  previous: ResumeTemplateBinding
  applied: ResumeTemplateBinding
}

export interface TemplateSwitchState {
  sessionKey: string | null
  open: boolean
  origin: 'toolbar' | 'layout'
  openedWith: ResumeTemplateBinding | null
  selectedBinding: ResumeTemplateBinding | null
  conflictBinding: ResumeTemplateBinding | null
  undoRecord: TemplateSwitchUndoRecord | null
  openDialog: (origin?: TemplateSwitchState['origin']) => boolean
  closeDialog: () => void
  selectTemplate: (binding: ResumeTemplateBinding) => void
  applyTemplate: (binding: ResumeTemplateBinding) => boolean
  undoTemplate: (record?: TemplateSwitchUndoRecord | null) => boolean
  synchronizeSession: () => void
}
