import type {
  AtsRecordId,
  AtsWritableFields,
} from '@/modules/optimization/contracts/ats'
import type { AtsAssessmentInput } from '@/modules/optimization/domain/ats/types'
import type { LucideIcon } from 'lucide-react'
import type { ElementType } from 'react'

export type {
  ChecklistOption,
  Priority,
  Mode,
  Severity,
  ScoreKey,
  SuggestionKind,
  ValueType,
  RawValue,
  AfterValue,
  Locate,
  Meta,
  AtsAssessmentMeta,
  ReadabilityIndex,
  FixChecklistItem,
  Action,
  Summary,
  ScoreItem,
  Scores,
  Evidence,
  WhyBlock,
  Suggestion,
  FixBlock,
  Finding,
  FindingsGroup,
  AtsRecordId,
  AtsEvaluationResult,
  AtsWritableFieldKey,
  AtsWritableFields,
  AtsCreatePayload,
  AtsLlmDraft,
} from '@/modules/optimization/contracts/ats'

export interface SeverityConfigVariant {
  label: string
  icon: ElementType
  textColor: string
  bgColor: string
  borderColor: string
  badgeBg: string
  badgeText: string
}

// 分析状态类型
export type AnalysisStatus =
  | 'idle'
  | 'uploading'
  | 'fetching'
  | 'sending'
  | 'thinking'
  | 'generating'
  | 'received'
  | 'saving'
  | 'complete'

// 步骤配置接口
export interface StepConfig {
  id: string
  icon: LucideIcon
  label: string
  activeStatus: AnalysisStatus | AnalysisStatus[]
}

// 分析状态接口
export interface AnalysisState {
  resumeId?: string
  status: AnalysisStatus
  logs: Record<string, string>
  reasoning: string
  content: string
}

export interface PendingAtsReport {
  owner: string
  assessment: AtsAssessmentInput
  payload: AtsWritableFields & {
    resume_id: string
    meta: { requestId: string }
  }
}

export interface AtsProgress {
  resumeId?: string
  reportId?: AtsRecordId
  offline?: boolean
  status: AnalysisStatus
  failedStep?: AnalysisStatus
  error?: string
  upload?: { owner: string; revision: string; id: string }
  pending?: PendingAtsReport
}
