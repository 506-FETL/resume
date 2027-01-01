import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.103.0'
import { BUCKET } from './constants.ts'

export async function deleteTrackerJobs(
  admin: SupabaseClient,
  owner: string,
  ids: string[],
) {
  const { data, error } = await admin.rpc('delete_tracker_jobs', {
    p_owner: owner,
    p_job_ids: ids,
  })

  if (error) throw error

  // 岗位已删除，存储异常不能让前端重新提交整批删除。
  const paths: string[] = data.file_paths

  for (let i = 0; i < paths.length; i += 1000) {
    const result = await admin.storage
      .from(BUCKET)
      .remove(paths.slice(i, i + 1000))
      .catch(() => null)

    if (!result || result.error) console.warn('submission_file_delete_failed')
  }

  return { deleted: data.deleted }
}
