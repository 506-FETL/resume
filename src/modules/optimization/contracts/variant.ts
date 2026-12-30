import type {
  VariantChange,
  VariantMetadata,
} from '@/modules/resume/contracts/schema/variant/types'
import type { DraftRevision } from '@/modules/resume/contracts/variant-draft'

export type GeneratorPhase =
  | 'idle'
  | 'parsing'
  | 'rewriting'
  | 'success'
  | 'error'
  | 'aborted'

export interface GenerateVariantArgs {
  parentResumeId: string
  jdText: string
  reuseKeywords?: string[]
}

export interface VariantStream {
  content?: string
  reasoning?: string
}

export type GenerationProgress =
  | ({ stage: 'parse' } & VariantStream)
  | { stage: 'keywords'; keywords: string[] }
  | ({ stage: 'rewrite'; changes?: VariantChange[] } & VariantStream)

export interface GenerationScope {
  ownerId: string | null
  signal: AbortSignal
  report(progress: GenerationProgress): void
}

export interface GeneratedVariant {
  draft: DraftRevision
  metadata: VariantMetadata
}
