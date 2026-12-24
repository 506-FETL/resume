import type { ResumeTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'

export interface TemplateSwitchUndoRecord {
  operationId: string
  sessionKey: string
  previous: ResumeTemplateBinding
  applied: ResumeTemplateBinding
}

export interface TemplateSwitchState {
  sessionKey: string | null
  open: boolean
  origin: 'toolbar' | 'layout'
  selectedBinding: ResumeTemplateBinding | null
  conflictBinding: ResumeTemplateBinding | null
  undoRecord: TemplateSwitchUndoRecord | null
  openDialog: (origin?: TemplateSwitchState['origin']) => boolean
  closeDialog: () => void
  selectTemplate: (binding: ResumeTemplateBinding) => void
  applyTemplate: (input: {
    binding: ResumeTemplateBinding
    contentKey: string
  }) => boolean
  undoTemplate: (operationId?: string) => boolean
  synchronizeSession: () => void
}
