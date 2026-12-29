import type {
  CloudDraftBody,
  DraftBody,
  VariantDraft,
} from '@/modules/resume/contracts/variant-draft'
import type {
  VariantChange,
  VariantMetadata,
} from '@/modules/resume/contracts/schema/variant/types'
import type { VariantStream } from '../../contracts/variant'
import type { EditableResumeView } from '../../domain/variant/types'
import type {
  ContentEvidence,
  PreparationRecord,
} from '../../domain/preparation/types'

export type SourceResume = {
  displayName?: string
  metadata?: VariantMetadata | null
} & (
  | { mode: 'offline'; snapshot: DraftBody }
  | { mode: 'cloud'; snapshot: CloudDraftBody }
)

interface DraftRequest {
  parentResumeId: string
  source: SourceResume
  draftId: string
  newlyReserved: boolean
  retryRevision?: string
  retryAttemptId?: string
  ownerId: string | null
  jdText: string
  keywords: string[]
  summary?: string
  assertCurrent(): void
}

interface RewritePlan {
  changes: VariantChange[]
  keywords: string[]
  generatedAt: string
  matchRate(keywords: string[], snapshot: DraftBody): number
}

export interface DraftPort {
  assertCanDerive(id: string): Promise<void>
  readParent(id: string): Promise<SourceResume | undefined>
  clone(request: DraftRequest): Promise<VariantDraft>
  apply(
    draft: VariantDraft,
    plan: RewritePlan,
    assertCurrent: () => void,
  ): Promise<{
    metadata: VariantMetadata
    revision: string
  }>
}

export interface PreparationPort {
  flush(id: string, owner: string | null): Promise<void>
  load(id: string, owner: string | null): Promise<PreparationRecord>
  reserve(
    key: string,
    offline: boolean,
  ): Promise<Pick<DraftRequest, 'draftId' | 'newlyReserved'>>
  update(
    id: string,
    owner: string | null,
    transform: (record: PreparationRecord) => PreparationRecord,
  ): Promise<void>
  derive(
    metadata: VariantMetadata | null | undefined,
    body: DraftBody,
  ): ContentEvidence[]
  release(key: string, draftId: string): Promise<void>
}

type Emit = (chunk: VariantStream) => void

export interface VariantGenerationPorts {
  drafts: DraftPort
  preparation: PreparationPort
  model: {
    parse(text: string, emit: Emit): Promise<string>
    rewrite(
      input: {
        resumeJson: EditableResumeView
        jdText: string
        keywords: string[]
      },
      emit: Emit,
    ): Promise<string>
  }
  now(): string
}
