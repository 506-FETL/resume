import type { ResumeSchema } from '@/modules/resume/contracts/schema/form'
import type { AtsEvaluationResult } from '@/modules/optimization/contracts/ats'

export type AdvancedToolKey = 'job-description' | 'formatter' | 'ats-preview'

export interface ResumeToolContext {
  resumeId: string
  resumeType: 'online' | 'offline'
  resume: ResumeSchema
  atsConfig: AtsEvaluationResult | null
}

export interface AdvancedToolDefinition {
  key: AdvancedToolKey
  title: string
  description: string
}

export type ToolTone =
  | 'default'
  | 'danger'
  | 'info'
  | 'primary'
  | 'success'
  | 'warning'
