import { getCurrentUser } from '@/modules/identity/adapters/supabase'
import { migrateOfflineResumesToCloud } from './indexeddb/storage/transfer'
import { uploadOfflineResumeToCloud } from './supabase/form'

export async function syncOfflineResumesToCloud(selectedIds?: string[]) {
  const user = await getCurrentUser()

  if (!user) {
    throw new Error('用户未登录，无法同步简历')
  }

  return migrateOfflineResumesToCloud(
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
    selectedIds,
    user.id,
  )
}
