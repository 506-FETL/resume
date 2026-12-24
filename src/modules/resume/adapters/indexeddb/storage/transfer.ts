import { resumeDeletionTarget } from '../../../contracts/deletion'
import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import type { ResumeType } from '@/modules/resume/contracts/schema/resume-type'
import { readSessionOwner } from '@/lib/transport/supabase/session'
import type { OfflineResumeRecord } from './database'
import { deleteOfflineResumes } from '../mutations'
import type { ReadOfflineResume } from '../queries'
import { TransferConflict } from '../../../domain/transfer'

/**
 * 将本地简历迁移到云端
 * 用于登录后同步本地数据
 */
export type PrepareTarget = (
  resume: OfflineResumeRecord,
  ownerId: string,
) => Promise<{ targetId: string; copyPreparation(): Promise<void> }>

type TransferResult =
  | { id: string; status: 'missing' }
  | { id: string; status: 'deferred' }
  | { id: string; status: 'failed'; message: string }
  | { id: string; status: 'synced'; targetId: string }
  | {
      id: string
      status: 'unconfirmed' | 'cleanup-pending' | 'conflict'
      targetId: string
      message: string
    }

export async function migrateOfflineResumesToCloud(
  read: ReadOfflineResume,
  uploadFn: (
    resume: {
      display_name: string
      description?: string
      type: ResumeType
      data: Partial<PersistedResumeSnapshot>
    },
    targetId: string,
    ownerId: string,
  ) => Promise<string>,
  prepareTarget: PrepareTarget,
  selectedIds: string[],
  expectedOwner?: string,
) {
  const ownerId = expectedOwner ?? (await readSessionOwner())?.id

  if (!ownerId) throw new Error('用户未登录，无法同步简历')

  const assertOwner = async () => {
    if ((await readSessionOwner())?.id !== ownerId)
      throw new Error('登录状态已改变，请使用发起同步时的账号重试')
  }

  await assertOwner()

  const items: TransferResult[] = []

  for (const id of new Set(selectedIds)) {
    let targetId: string | undefined
    let confirmed = false

    try {
      await assertOwner()

      const resume = await read(id)

      if (!resume) {
        items.push({ id, status: 'missing' })
        continue
      }
      if (resume.derived_status === 'generating') {
        items.push({ id, status: 'deferred' })
        continue
      }

      const snapshotSignature = JSON.stringify(resume)
      const target = await prepareTarget(resume, ownerId)

      await assertOwner()
      targetId = target.targetId

      const uploadedId = await uploadFn(
        {
          display_name: resume.display_name,
          description: resume.description,
          type: resume.type,
          data: resume.data,
        },
        targetId,
        ownerId,
      )

      if (uploadedId !== targetId) throw new Error('同步目标不一致，请重试')

      confirmed = true
      await assertOwner()
      await target.copyPreparation()

      const [removal] = await deleteOfflineResumes({
        source: 'transfer',
        target: resumeDeletionTarget(resume),
        assertOwner,
        snapshot: snapshotSignature,
      })

      if (removal.status === 'busy')
        throw new Error('仍在生成简历副本，已保留本地简历，请稍后重试')
      if (removal.status !== 'removed')
        throw new Error('本地简历有新修改或不可用，请先核对云端副本')

      items.push({ id, status: 'synced', targetId })
    } catch (error) {
      const message = error instanceof Error ? error.message : '同步失败'

      if (!targetId) items.push({ id, status: 'failed', message })
      else
        items.push({
          id,
          targetId,
          message,
          status: confirmed
            ? 'cleanup-pending'
            : error instanceof TransferConflict
              ? 'conflict'
              : 'unconfirmed',
        })
    }
  }

  const successIds = items
    .filter((item) => item.status === 'synced')
    .map((item) => item.id)

  const count = (status: TransferResult['status']) =>
    items.filter((item) => item.status === status).length

  return {
    items,
    successIds,
    success: successIds.length,
    failed: count('failed'),
    deferred: count('deferred'),
    unconfirmed: count('unconfirmed'),
    cleanupPending: count('cleanup-pending'),
    conflicts: count('conflict'),
  }
}
