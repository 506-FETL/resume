import type { GeneratorPhase } from '@/modules/optimization/domain/variant/types'
import type { LucideIcon } from 'lucide-react'
import type {
  DerivedStatus,
  PersistedResumeSnapshot,
  ResumeSchema,
  VariantChange,
  VariantMetadata,
} from '@/modules/resume/contracts/snapshot'
import type {
  VariantLineage,
  VariantTreeNode,
} from '@/modules/optimization/adapters/variant'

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
} from '@/modules/optimization/domain/variant/types'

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
