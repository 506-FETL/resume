import type { ReadOfflineResume } from '../adapters/indexeddb/queries'
import { readSessionOwner } from '@/lib/transport/supabase/session'
import {
  migrateOfflineResumesToCloud,
  type PrepareTarget,
} from '../adapters/indexeddb/storage/transfer'
import { uploadOfflineResumeToCloud } from '../adapters/supabase/form'

export async function syncOfflineResumesToCloud(
  read: ReadOfflineResume,
  prepareTarget: PrepareTarget,
  selectedIds: string[],
) {
  const user = await readSessionOwner()

  if (!user) {
    throw new Error('用户未登录，无法同步简历')
  }

  return migrateOfflineResumesToCloud(
    read,
    async (resume, targetId, ownerId) => {
      const onlineResume = await uploadOfflineResumeToCloud(
        resume.data,
        {
          display_name: resume.display_name,
          description: resume.description,
        },
        resume.type,
        { resumeId: targetId, expectedOwner: ownerId },
      )

      return onlineResume.resume_id
    },
    prepareTarget,
    selectedIds,
    user.id,
  )
}
