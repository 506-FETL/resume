import { ExperienceSourceError } from '../contracts/types'

export type UploadAttempt = 'sent' | 'new-required' | 'revision-changed'

// 未知结果只能核实同一操作。只有确定没有可复用回执，才让用户决定是否发起新的写入。
export function uploadFailure(error: unknown) {
  if (error instanceof ExperienceSourceError) {
    if (error.code === 'operation_missing')
      return { status: 'failed', attempt: 'new-required' } as const
    if (error.code === 'source_version_conflict')
      return { status: 'failed', attempt: 'revision-changed' } as const
    if (error.outcome === 'unknown') return { status: 'unknown' } as const
  }

  return { status: 'failed' } as const
}
