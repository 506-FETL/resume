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
  startGenerate: (args: GenerateVariantArgs) => Promise<void>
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
  owner(): string | null
  subscribeOwner(listener: (id: string | null) => void): () => void
  generate(
    args: GenerateVariantArgs,
    scope: GenerationScope,
  ): Promise<GeneratedVariant>
  markDraftFailed(draft: DraftRevision, message: string): Promise<string>
  discardDraft(draft: DraftRemoval): Promise<void>
}
