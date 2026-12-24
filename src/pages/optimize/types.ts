import type { AtsRecordId } from '@/modules/optimization/contracts/ats'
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
  AtsPersistPatch,
  AtsCreatePayload,
  AtsLlmDraft,
} from '@/modules/optimization/contracts/ats'

export interface ResumeItem {
  id: string
  name: string
  date: string
  score: number
}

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

export interface AtsProgress {
  resumeId?: string
  reportId?: AtsRecordId
  offline?: boolean
  status: AnalysisStatus
  failedStep?: AnalysisStatus
}
