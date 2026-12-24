import type { ResumeToolContext } from '@/modules/optimization/ui/tools/types'
import type { JobDescriptionComparisonResult } from './types'
import type { AnalysisState, StepConfig } from '@/pages/optimize/types'
import { Brain, CloudUpload, FileText, Sparkles } from 'lucide-react'
import { ANALYSIS_INITIAL_STATE } from '@/pages/optimize/const'

export interface JobDescriptionToolSession {
  jobDescription: string
  jobDescriptionEdited?: boolean
  comparedDescription?: string
  comparedResume?: string
  result: JobDescriptionComparisonResult | null
  analyzing: boolean
  analysisState: AnalysisState
  analysisOpen: boolean
  analysisError: string | null
}

export const JOB_DESCRIPTION_ANALYSIS_STEPS: StepConfig[] = [
  {
    id: 'send',
    icon: CloudUpload,
    label: '提交简历正文和职位描述',
    activeStatus: 'sending',
  },
  {
    id: 'thinking',
    icon: Brain,
    label: '分析岗位要求和相关经历',
    activeStatus: 'thinking',
  },
  {
    id: 'result',
    icon: FileText,
    label: '整理建议',
    activeStatus: ['generating', 'received'],
  },
  {
    id: 'display',
    icon: Sparkles,
    label: '核对并展示比对结果',
    activeStatus: 'complete',
  },
] as const

export function createInitialJobDescriptionAnalysisState(): AnalysisState {
  return {
    ...ANALYSIS_INITIAL_STATE,
    logs: {},
  }
}

export function createInitialJobDescriptionToolSession(): JobDescriptionToolSession {
  return {
    jobDescription: '',
    result: null,
    analyzing: false,
    analysisState: createInitialJobDescriptionAnalysisState(),
    analysisOpen: false,
    analysisError: null,
  }
}

export function getJobDescriptionSessionKey(
  resumeId: string,
  resumeType: ResumeToolContext['resumeType'],
) {
  return `${resumeType}:${resumeId}`
}
