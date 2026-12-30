import type {
  CloudDraftBody,
  DraftBody,
  NewVariant,
  DraftRevision,
} from '@/modules/resume/contracts/variant-draft'
import type { VariantMetadata } from '@/modules/resume/contracts/schema/variant/types'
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

export interface DraftPort {
  assertCanDerive(id: string): Promise<void>
  readParent(id: string): Promise<SourceResume | undefined>
  save(
    input: NewVariant,
    owner: string | null,
    assertCurrent: () => void,
  ): Promise<DraftRevision>
}

export interface PreparationPort {
  flush(id: string, owner: string | null): Promise<void>
  load(id: string, owner: string | null): Promise<PreparationRecord>
  update(
    id: string,
    owner: string | null,
    transform: (record: PreparationRecord) => PreparationRecord,
  ): Promise<void>
  derive(
    metadata: VariantMetadata | null | undefined,
    body: DraftBody,
  ): ContentEvidence[]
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
