import type { GeneratorPhase } from '@/modules/optimization/contracts/variant'
import type { LucideIcon } from 'lucide-react'
import type {
  DerivedStatus,
  VariantChange,
  VariantMetadata,
} from '@/modules/resume/contracts/schema/variant/types'
import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import type { ResumeSchema } from '@/modules/resume/contracts/schema/form'
import type {
  VariantLineage,
  VariantTreeNode,
} from '@/modules/optimization/contracts/variant-lineage'

export type {
  DerivedStatus,
  VariantChange,
  VariantLineage,
  VariantMetadata,
  VariantTreeNode,
}

export type {
  GenerateVariantArgs,
  GeneratorPhase,
} from '@/modules/optimization/contracts/variant'

export interface VariantAnalysisLog {
  id: string
  timestamp: string
  level: 'info' | 'warn' | 'error'
  message: string
}

export interface GeneratorState {
  phase: GeneratorPhase
  draftResumeId: string | null
  keywords: string[]
  changes: VariantChange[]
  completedSections: Array<keyof ResumeSchema>
  errorMessage: string | null
  matchRate: number
  parseReasoning: string
  rewriteReasoning: string
  rewriteContent: string
  logs: VariantAnalysisLog[]
}

export interface VariantStepConfig {
  id: 'parsing' | 'thinking' | 'cloning' | 'rewriting' | 'validating' | 'done'
  label: string
  icon: LucideIcon
}

export type ResumeFilterMode = 'all' | 'originals' | 'variants'

export interface VariantApplyContext {
  snapshot: PersistedResumeSnapshot
}
