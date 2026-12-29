import type { ReadOfflineResume } from '../adapters/indexeddb/queries'
import { readSessionOwner } from '@/lib/transport/supabase/session'
import {
  migrateOfflineResumesToCloud,
  type OnSynced,
  type PrepareTarget,
} from '../adapters/indexeddb/storage/transfer'
import {
  uploadOfflineResumeToCloud,
  verifyOfflineResumeTarget,
} from '../adapters/supabase/form'

export async function syncOfflineResumesToCloud(
  read: ReadOfflineResume,
  prepareTarget: PrepareTarget,
  selectedIds: string[],
  onSynced?: OnSynced,
) {
  const user = await readSessionOwner()

  if (!user) {
    throw new Error('用户未登录，无法同步简历')
  }

  return migrateOfflineResumesToCloud(
    read,
    async (resume, target, ownerId) => {
      const info = {
        display_name: resume.display_name,
        description: resume.description,
        parent_resume_id: resume.parent_resume_id,
        linked_jd_text: resume.linked_jd_text,
        derived_metadata: resume.derived_metadata,
        derived_status: resume.derived_status,
      }

      const options = {
        resumeId: target.targetId,
        expectedOwner: ownerId,
        requireExisting: target.requireExisting,
        recordInsert: target.recordInsert,
        assertCurrent: target.assertCurrent,
      }

      const args = [resume.data, info, resume.type, options] as const
      const onlineResume = await uploadOfflineResumeToCloud(...args)

      return {
        targetId: onlineResume.resume_id,
        verifyBeforeCleanup: () => verifyOfflineResumeTarget(...args),
      }
    },
    prepareTarget,
    selectedIds,
    user.id,
    onSynced,
  )
}
