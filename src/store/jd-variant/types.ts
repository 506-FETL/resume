import type {
  DraftRemoval,
  DraftRevision,
} from '@/modules/resume/contracts/variant-draft'
import type {
  GenerateVariantArgs,
  GeneratorPhase,
  GeneratedVariant,
  GenerationScope,
} from '@/modules/optimization/contracts/variant'
import type { ResumeSchema } from '@/modules/resume/contracts/schema/form'
import type { VariantChange } from '@/modules/resume/contracts/schema/variant/types'

export interface VariantTask {
  parentResumeId: string
  job?: { id: string; jdText: string }
  submittedJd?: string
  // 收到副本回执前保留明确选择的重试目标。冲突后必须重新选择。
  retryDraft?: GenerateVariantArgs['retryDraft'] | null
  forkedFrom?: GenerateVariantArgs['forkedFrom']
  phase: GeneratorPhase
  draftResumeId: string | null
  draftRevision?: DraftRemoval
  keywords: string[]
  changes: VariantChange[]
  completedSections: Array<keyof ResumeSchema>
  errorMessage: string | null
  matchRate: number
  parseReasoning: string
  rewriteReasoning: string
  rewriteContent: string
}

export interface JdVariantStore {
  tasks: Record<string, VariantTask>
  startGenerate: (
    args: GenerateVariantArgs,
    job?: VariantTask['job'],
  ) => Promise<void>
  abortTask: (parentResumeId: string) => void
  discardTask: (parentResumeId: string) => Promise<void>
  clearTask: (parentResumeId: string) => void
}

export function makeIdleTask(parentResumeId: string): VariantTask {
  return {
    parentResumeId,
    phase: 'idle',
    draftResumeId: null,
    draftRevision: undefined,
    keywords: [],
    changes: [],
    completedSections: [],
    errorMessage: null,
    matchRate: 0,
    parseReasoning: '',
    rewriteReasoning: '',
    rewriteContent: '',
  }
}

export interface VariantPorts {
  generate(
    args: GenerateVariantArgs,
    scope: GenerationScope,
  ): Promise<GeneratedVariant>
  onDraftWritten(draft: DraftRevision): void
  markDraftFailed(draft: DraftRevision, message: string): Promise<string>
  loadDiscardDraft(): Promise<(draft: DraftRemoval) => Promise<void>>
}
