import type { OfflineResumeRecord } from './offline-record'

export interface ResumeDeletionImpact {
  revision: string
  versions: number
  shares: number
  comments: number
  jobs: number
  dependent: boolean
}

export interface ResumeDeletionTarget {
  readonly impact?: ResumeDeletionImpact
  readonly generatingFor?: string
  readonly id: string
  readonly revision: string | null
}

export interface ResumeDeletionReceipt {
  id: string
  status: 'removed' | 'changed' | 'unavailable' | 'busy' | 'unknown'
  backup?: OfflineResumeRecord
}

// 直接保留数据源的时间精度。只有未更新过的旧记录允许使用创建时间。
export function resumeDeletionTarget(row: {
  resume_id: string
  updated_at?: string | null
  created_at?: string | null
  parent_resume_id?: string | null
  derived_status?: OfflineResumeRecord['derived_status']
}): ResumeDeletionTarget {
  return {
    id: row.resume_id,
    ...(row.derived_status === 'generating' &&
      row.parent_resume_id && {
        generatingFor: row.parent_resume_id,
      }),
    revision: row.updated_at || row.created_at || null,
  }
}
