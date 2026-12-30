import type { PreparedResumeCreation } from '../contracts/creation'
import { readStoredResume } from '@/modules/resume/adapters/indexeddb/offline-storage'
import { createOfflineResumeFromSnapshot } from '@/modules/resume/adapters/indexeddb/mutations'
import {
  createResumeFromSnapshot,
  findPreparedCloudResume,
} from '@/modules/resume/adapters/supabase/create-snapshot'
import { createdResumeResult } from './prepare'

export async function persistPreparedResume(prepared: PreparedResumeCreation) {
  const local = prepared.mode === 'local'

  try {
    const row = local
      ? await createOfflineResumeFromSnapshot(prepared)
      : await createResumeFromSnapshot(prepared)

    return createdResumeResult(prepared, row)
  } catch (error) {
    if (
      local &&
      !(error instanceof DOMException && error.name === 'ConstraintError')
    )
      throw error
    if (
      error &&
      typeof error === 'object' &&
      'code' in error &&
      error.code === '42501'
    )
      throw new Error('没有权限创建这份云端简历')

    // 唯一键冲突或响应丢失，只按原编号确认一次，重试仍用同一编号。
    const existing = local
      ? await readStoredResume(prepared.resumeId)
      : await findPreparedCloudResume(prepared)

    if (!existing) throw new Error('无法确认创建结果，请重试。')

    return createdResumeResult(prepared, existing)
  }
}
