import { stableSerialize } from '../history/snapshot'
import { RENDER_FIELDS } from '../../contracts/persisted-fields'
import type { DerivedStatus } from '../../contracts/schema/variant/types'
import {
  DraftConflict,
  MAX_VARIANT_DEPTH,
  type DraftRevision,
  type DraftBody,
  type DraftIdentity,
} from '../../contracts/variant-draft'

export { DraftConflict }

export type {
  DraftRevision,
  DraftRemoval,
  VariantDraft,
  DraftIdentity,
  DraftBody,
} from '../../contracts/variant-draft'

export function assertDerivationAllowed(
  sourceStatus: DerivedStatus | null | undefined,
  sourceDepth: number,
) {
  if (sourceStatus && sourceStatus !== 'ready')
    throw new Error('源简历尚未生成成功，请选择已完成的简历。')
  if (sourceDepth >= MAX_VARIANT_DEPTH)
    throw new Error('已达到派生层级上限，请基于原始简历派生。')
}

export function assertPendingDraft<
  T extends {
    resume_id: string
    updated_at: string
    derived_status?: DerivedStatus | null
  },
>(row: T | null | undefined, draft: DraftRevision): asserts row is T {
  if (
    !row ||
    row.resume_id !== draft.draftId ||
    row.derived_status !== 'generating' ||
    row.updated_at !== draft.revision
  )
    throw new DraftConflict()
}

export function assertFailedRevision(
  row:
    | { updated_at: string; derived_status?: DerivedStatus | null }
    | null
    | undefined,
  revision: string,
) {
  if (row?.derived_status === 'generating')
    throw new DraftConflict('in-progress')
  if (
    !revision ||
    row?.derived_status !== 'failed' ||
    row.updated_at !== revision
  )
    throw new DraftConflict()
}

export function assertDraftIdentity(
  expected: DraftIdentity,
  row: {
    resume_id: string
    parent_resume_id?: string | null
    linked_jd_text?: string | null
    derived_status?: DerivedStatus | null
    updated_at: string
  },
) {
  if (
    row.resume_id !== expected.draftId ||
    row.parent_resume_id !== expected.parentResumeId ||
    row.resume_id === row.parent_resume_id ||
    row.linked_jd_text !== expected.jdText
  )
    throw new Error('派生目标不一致')

  if (!row.updated_at || !row.derived_status) throw new DraftConflict()
}

export function assertDraftBody(actual: DraftBody, expected: DraftBody) {
  for (const field of RENDER_FIELDS) {
    const key = field === 'template_binding' ? 'templateBinding' : field

    if (
      stableSerialize(actual[key] ?? null) !==
      stableSerialize(expected[key] ?? null)
    )
      throw new DraftConflict()
  }
}

export function initialVariantFields(
  args: {
    keywords: string[]
    summary?: string
    jdText: string
    retryAttemptId?: string
  },
  name: string,
  parentResumeId: string,
  now: Date,
) {
  const title = args.summary?.slice(0, 16) || args.keywords[0] || 'JD 变体'

  return {
    display_name: `${name} - ${title}`,
    description: `JD 变体 · ${now.toLocaleDateString()}`,
    parent_resume_id: parentResumeId,
    linked_jd_text: args.jdText,
    derived_metadata: {
      ...(args.retryAttemptId && { retryAttemptId: args.retryAttemptId }),
      keywords: args.keywords,
      changes: [],
      generatedAt: now.toISOString(),
      matchRate: 0,
    },
    derived_status: 'generating' as const,
  }
}
