import type {
  JobSubmission,
  JobSubmissionMaterial,
  SubmissionRevision,
  JobSubmissionState,
} from '../../contracts/submissions'
import supabase from '@/lib/transport/supabase/client'
import { readSessionOwner } from '@/lib/transport/supabase/session'
import { submissionState } from '../../domain/process/submissions'
import type { TrackerRequestGuard } from '../../contracts/account'

const SUMMARY_FIELDS =
  'id,user_id,job_id,is_primary,submitted_on,channel,note,created_at,supplemented_at,jd_updated_at,material_kind,resume_id,version_id,file_name,file_mime,file_size'

export async function listJobSubmissions(
  jobId: string,
  assertUser?: TrackerRequestGuard,
): Promise<JobSubmission[]> {
  const user = await readSessionOwner()

  assertUser?.(user?.id ?? null)

  if (!user) throw new Error('请先登录')

  const { data, error } = await supabase
    .from('job_submissions')
    .select(SUMMARY_FIELDS)
    .eq('job_id', jobId)
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })

  assertUser?.(user.id)

  if (error) {
    throw new Error(
      error.code === 'PGRST205'
        ? '投递记录服务暂时不可用，请稍后重试'
        : error.message || '暂时无法读取投递记录，请稍后重试',
      { cause: error },
    )
  }

  return (data ?? []) as JobSubmission[]
}

export async function getJobSubmissionState(
  jobId: string,
  assertUser?: TrackerRequestGuard,
): Promise<JobSubmissionState> {
  return submissionState(await listJobSubmissions(jobId, assertUser))
}

export async function getJobSubmissionJd(
  id: string,
  assertUser?: TrackerRequestGuard,
): Promise<Pick<JobSubmissionMaterial, 'jdText' | 'jdUpdatedAt'>> {
  const user = await readSessionOwner()

  assertUser?.(user?.id ?? null)

  if (!user) throw new Error('请先登录')

  const { data, error } = await supabase
    .from('job_submissions')
    .select('jd_text,jd_updated_at')
    .eq('id', id)
    .eq('user_id', user.id)
    .single()

  assertUser?.(user.id)

  if (error) throw new Error('无法读取 JD 副本，请重试', { cause: error })

  return { jdText: data.jd_text, jdUpdatedAt: data.jd_updated_at }
}

export async function listJobSubmissionRevisions(
  id: string,
  assertUser?: TrackerRequestGuard,
): Promise<SubmissionRevision[]> {
  const user = await readSessionOwner()

  assertUser?.(user?.id ?? null)

  if (!user) throw new Error('请先登录')

  const { data, error } = await supabase
    .from('job_submission_revisions')
    .select('id,submission_id,created_at,reason')
    .eq('submission_id', id)
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })

  assertUser?.(user.id)

  if (error) throw new Error('无法读取更正历史，请重试', { cause: error })

  return data ?? []
}
