import type { DerivedStatus, VariantMetadata } from './schema/variant/types'
import type { PersistedResumeSnapshot } from './schema/persisted'

// 根稿深度为零。云端写入边界见 assert_resume_derivation。
export const MAX_VARIANT_DEPTH = 5

export type DraftBody = Partial<PersistedResumeSnapshot>

// 历史记录可能缺少表单项。派生重试比较落库原值，只要求模板引用可用。
export type CloudDraftBody = DraftBody &
  Pick<PersistedResumeSnapshot, 'templateBinding'>

export interface DraftIdentity {
  draftId: string
  parentResumeId: string
  jdText: string
}

export interface DraftRevision {
  draftId: string
  revision: string
  ownerId?: string
}

export interface DraftRemoval extends DraftRevision {
  parentResumeId: string | null
  status: DerivedStatus
}

export interface VariantDraft extends DraftIdentity, DraftRevision {
  snapshot: DraftBody
  completed?: VariantMetadata
}

export class DraftConflict extends Error {
  readonly reason: 'changed' | 'in-progress'

  constructor(reason: 'changed' | 'in-progress' = 'changed') {
    super(
      reason === 'in-progress'
        ? '岗位副本已更改，其他窗口正在生成，请稍后核对。'
        : '岗位副本已更改或删除，请先在简历库核对。',
    )

    this.reason = reason
  }
}
