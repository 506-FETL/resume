import type { createStructuredRequests } from '@/modules/optimization/application/structured'
import type { parseLlmJsonObject } from '@/modules/model/contracts/parse-json'
import type {
  GenerateVariantArgs,
  GeneratorPhase,
} from '@/modules/optimization/domain/variant/types'
import type {
  ResumeSchema,
  VariantChange,
} from '@/modules/resume/contracts/snapshot'

export interface VariantTask {
  parentResumeId: string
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

export type VariantModel = Pick<
  ReturnType<typeof createStructuredRequests>,
  'runJdVariantParse' | 'runJdVariantRewrite'
> & { parseLlmJsonObject: typeof parseLlmJsonObject }

export interface VariantPorts {
  owner(): string | null
  subscribeOwner(listener: (id: string | null) => void): () => void
  loadModel(): Promise<VariantModel>
}
