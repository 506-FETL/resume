import { readSessionOwner } from '@/lib/transport/supabase/session'
import { resumeDeletionTarget } from '../contracts/deletion'
import type { OfflineResumeRecord } from '../contracts/offline-record'
import { deleteOfflineResumes } from './indexeddb/mutations'
import type { ReadOfflineResume } from './indexeddb/queries'
import { offlineTransferData } from './indexeddb/storage/transfer'
import { uploadOfflineResumeToCloud } from './supabase/form'

type TransferResult =
  | { id: string; status: 'synced'; targetId: string }
  | { id: string; status: 'missing' | 'deferred' }
  | { id: string; status: 'failed' | 'cleanup-pending'; message: string }

export async function syncOfflineResumesToCloud(
  read: ReadOfflineResume,
  prepareTarget: (
    resume: OfflineResumeRecord,
    owner: string,
  ) => Promise<{
    targetId: string
    parentTargetId?: string
    assertCurrent?: () => void
    copyPreparation(): Promise<void>
  }>,
  selectedIds: string[],
  onSynced?: (id: string, targetId: string) => void,
) {
  const user = await readSessionOwner()

  if (!user) throw new Error('用户未登录，无法同步简历')

  const owner = user.id
  const pending = new Set(selectedIds)
  const results = new Map<string, TransferResult>()

  async function transfer(id: string): Promise<TransferResult> {
    let uploaded = false

    try {
      const resume = await read(id)

      if (!resume) return { id, status: 'missing' }
      if (resume.derived_status === 'generating')
        return { id, status: 'deferred' }

      const parent = resume.parent_resume_id

      // 父稿先入库，子稿使用云端编号。未选中的父稿只读取之前保存的映射。
      if (parent && pending.has(parent)) await visit(parent)
      if (
        parent &&
        selectedIds.includes(parent) &&
        results.get(parent)?.status !== 'synced'
      )
        throw new Error('请先同步源简历')

      const data = offlineTransferData(resume.data)
      const target = await prepareTarget({ ...resume, data }, owner)

      if (parent && !target.parentTargetId) throw new Error('请先同步源简历')

      const { targetId, assertCurrent } = target

      const saved = await uploadOfflineResumeToCloud(
        data,
        {
          display_name: resume.display_name,
          description: resume.description,
          parent_resume_id: target.parentTargetId ?? null,
          linked_jd_text: resume.linked_jd_text,
          derived_metadata: resume.derived_metadata,
          derived_status: resume.derived_status,
        },
        resume.type,
        { resumeId: targetId, expectedOwner: owner },
      )

      if (saved.resume_id !== targetId)
        throw new Error('同步目标不一致，请重试')

      uploaded = true
      assertCurrent?.()
      await target.copyPreparation()
      assertCurrent?.()

      const [removal] = await deleteOfflineResumes(
        [resumeDeletionTarget(resume)],
        { transfer: true },
      )

      if (removal.status !== 'removed')
        throw new Error('本地简历有新修改或不可用，请先核对云端副本')

      return { id, status: 'synced', targetId }
    } catch (error) {
      return {
        id,
        status: uploaded ? 'cleanup-pending' : 'failed',
        message: error instanceof Error ? error.message : '同步失败',
      }
    }
  }

  async function visit(id: string) {
    pending.delete(id)

    const result = await transfer(id)

    results.set(id, result)

    if (result.status === 'synced') onSynced?.(id, result.targetId)
  }

  for (const id of pending) await visit(id)

  return [...results.values()]
}
