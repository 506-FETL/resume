import { beginResumeInitialization } from '@/modules/resume/adapters/automerge/initialization'
import { resolveResumeTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'
import type {
  CreatedResumeIdentity,
  CreatedTemplateResume,
  ResumeCreationPersistence,
} from '@/modules/resume/creation/contracts/creation'
import { CreationWriteRejected } from '@/modules/resume/creation/contracts/creation'
import { readStoredResume } from '@/modules/resume/adapters/indexeddb/offline-storage'
import { createOfflineResumeFromSnapshot } from '@/modules/resume/adapters/indexeddb/mutations'
import {
  createResumeFromSnapshot,
  findPreparedCloudResume,
} from '@/modules/resume/adapters/supabase/create-snapshot'
import { createdResumeResult } from './prepare'

function cloudInsertFailure(reason: unknown): never {
  if (reason && typeof reason === 'object' && 'code' in reason) {
    switch (reason.code) {
      case '42501':
        throw new CreationWriteRejected('没有权限创建这份云端简历', reason)
      case '23502':
      case '23503':
      case '23514':
      case '22023':
        throw new CreationWriteRejected('无法保存，请检查简历内容', reason)
      case '40001':
      case '40P01':
      case '55P03':
        throw new CreationWriteRejected('本次未保存简历，请重试', reason)
    }
  }

  // 唯一键冲突可能是同一操作已提交，和传输中断一样要先核实。
  throw reason
}

function localInsertFailure(reason: unknown): never {
  if (
    reason instanceof DOMException &&
    [
      'QuotaExceededError',
      'DataError',
      'DataCloneError',
      'ReadOnlyError',
      'AbortError',
    ].includes(reason.name)
  )
    throw new CreationWriteRejected('无法在本设备保存简历，请重试', reason)

  throw reason
}

export async function readCreationResult(
  target: CreatedResumeIdentity,
): Promise<CreatedTemplateResume | null> {
  const record =
    target.mode === 'local'
      ? await readStoredResume(target.resumeId)
      : await findPreparedCloudResume(target)

  if (!record) return null

  const binding =
    'data' in record ? record.data?.templateBinding : record.template_binding

  return {
    resumeId: record.resume_id,
    mode: target.mode,
    displayName: record.display_name ?? '我的简历',
    description: record.description ?? '',
    type: 'default',
    createdAt: record.created_at,
    updatedAt: record.updated_at ?? record.created_at,
    templateBinding: resolveResumeTemplateBinding(binding),
  }
}

export const browserResumePersistence: ResumeCreationPersistence = {
  find: readCreationResult,
  async insert(prepared) {
    if (prepared.mode === 'local')
      return createdResumeResult(
        prepared,
        await createOfflineResumeFromSnapshot(prepared).catch(
          localInsertFailure,
        ),
      )

    const remember = beginResumeInitialization(
      prepared.ownerId,
      prepared.resumeId,
    )

    const record =
      await createResumeFromSnapshot(prepared).catch(cloudInsertFailure)

    if (prepared.ownerId && record.updated_at)
      remember?.({
        ownerId: prepared.ownerId,
        resumeId: record.resume_id,
        updatedAt: record.updated_at,
        snapshot: record.snapshot,
      })

    return createdResumeResult(prepared, record)
  },
}
