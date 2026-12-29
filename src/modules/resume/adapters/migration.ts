import type { ReadOfflineResume } from './indexeddb/queries'
import {
  migrateOfflineResumesToCloud,
  type OnSynced,
  type PrepareTarget,
} from './indexeddb/storage/transfer'
import { uploadOfflineResumeToCloud } from './supabase/form'

export async function syncOfflineResumesToCloud(
  read: ReadOfflineResume,
  prepareTarget: PrepareTarget,
  selectedIds: string[],
  onSynced?: OnSynced,
) {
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
        mode: target.mode,
        recordInsert: target.recordInsert,
        assertCurrent: target.assertCurrent,
      }

      const { resume_id } = await uploadOfflineResumeToCloud(
        resume.data,
        info,
        resume.type,
        options,
      )

      return { targetId: resume_id }
    },
    prepareTarget,
    selectedIds,
    undefined,
    onSynced,
  )
}
