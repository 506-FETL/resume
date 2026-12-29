import type {
  VariantChange,
  VariantMetadata,
} from '@/modules/resume/contracts/schema/variant/types'
import type { DraftRemoval } from '@/modules/resume/contracts/variant-draft'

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
  retryDraft?: { draftId: string; revision: string; attemptId?: string }
  forkedFrom?: { draftId: string; revision: string }
}

export interface VariantStream {
  content?: string
  reasoning?: string
}

export type GenerationProgress =
  | ({ stage: 'parse' } & VariantStream)
  | { stage: 'keywords'; keywords: string[] }
  | { stage: 'draft'; draft: DraftRemoval }
  | ({ stage: 'rewrite'; changes?: VariantChange[] } & VariantStream)
  | { stage: 'conflict' }

export interface GenerationScope {
  ownerId: string | null
  signal: AbortSignal
  assertCurrent(): void
  report(progress: GenerationProgress): void
}

export interface GeneratedVariant {
  draft: DraftRemoval
  metadata: VariantMetadata
}
