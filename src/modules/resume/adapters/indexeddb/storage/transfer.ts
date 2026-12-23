import { resumeDeletionTarget } from '../../../contracts/deletion'
import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import type { ResumeType } from '@/modules/resume/contracts/schema/resume-type'
import { readSessionOwner } from '@/lib/transport/supabase/session'
import { getDB, type OfflineResumeRecord } from './database'
import { deleteOfflineResumes } from '../mutations'
import type { ReadOfflineResume } from '../queries'

/**
 * 将本地简历迁移到云端
 * 用于登录后同步本地数据
 */
export type PrepareTarget = (
  resume: OfflineResumeRecord,
  ownerId: string,
) => Promise<string>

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
  selectedIds?: string[],
  expectedOwner?: string,
): Promise<{
  success: number
  failed: number
  errors: string[]
  successIds: string[]
}> {
  const ownerId = expectedOwner ?? (await readSessionOwner())?.id

  const assertOwner = async () => {
    if (!ownerId || (await readSessionOwner())?.id !== ownerId)
      throw new Error('登录状态已改变，请使用发起同步时的账号重试')
  }

  await assertOwner()

  const ids =
    selectedIds ??
    (await getDB().then(async (db) => {
      const keys = await db.getAllKeysFromIndex('resumes', 'created_at')

      return keys.reverse()
    }))

  let success = 0
  let failed = 0
  const errors: string[] = []
  const successIds: string[] = []

  for (const id of new Set(ids)) {
    let displayName = '本地简历'

    try {
      await assertOwner()

      const resume = await read(id)

      if (!resume) continue

      displayName = resume.display_name

      const snapshotSignature = JSON.stringify(resume)

      const targetId = await prepareTarget(resume, ownerId!)

      await assertOwner()

      const uploadedId = await uploadFn(
        {
          display_name: resume.display_name,
          description: resume.description,
          type: resume.type,
          data: resume.data,
        },
        targetId,
        ownerId!,
      )

      if (uploadedId !== targetId) throw new Error('同步目标不一致，请重试')

      await assertOwner()

      // 上传成功后删除本地简历
      const [removal] = await deleteOfflineResumes({
        source: 'transfer',
        target: resumeDeletionTarget(resume),
        assertOwner,
        snapshot: snapshotSignature,
      })

      if (removal.status !== 'removed')
        throw new Error(
          '同步期间本地简历已变化或不可用，请核对云端副本后再处理。',
        )

      success++
      successIds.push(resume.resume_id)
    } catch (error) {
      failed++

      const errorMsg = error instanceof Error ? error.message : '未知错误'

      errors.push(`${displayName}: ${errorMsg}`)
      console.error(`迁移简历失败: ${displayName}`, error)
    }
  }

  return { success, failed, errors, successIds }
}
