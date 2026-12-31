import type {
  JobSubmission,
  JobSubmissionMaterial,
  SubmissionRevision,
} from '../../contracts/submissions'
import supabase from '@/lib/transport/supabase/client'
import { trackerProcessError } from '../process-error'
import { trackerOwner } from '../owner'

const SUMMARY_FIELDS =
  'id,user_id,job_id,submitted_on,channel,note,created_at,supplemented_at,jd_updated_at,material_kind,resume_id,version_id,file_name,file_mime,file_size'

interface SubmissionResponse<T> {
  data: T | null
  error: { message: string; code: string } | null
  status: number
}

async function readSubmission<T>(
  query: (owner: string) => PromiseLike<SubmissionResponse<T>>,
  message?: string,
) {
  const owner = trackerOwner()
  let response: SubmissionResponse<T>

  try {
    response = await query(owner)
  } catch (cause) {
    throw trackerProcessError(cause, undefined, message)
  }

  const { data, error, status } = response

  if (error) {
    const detail =
      message ??
      (error.code === 'PGRST205'
        ? '投递记录服务暂时不可用，请稍后重试'
        : error.message || '暂时无法读取投递记录，请稍后重试')

    throw trackerProcessError(error, status, detail)
  }

  return data
}

export function getJobSubmission(jobId: string) {
  return readSubmission<JobSubmission>((owner) =>
    supabase
      .from('job_submissions')
      .select(SUMMARY_FIELDS)
      .eq('job_id', jobId)
      .eq('user_id', owner)
      .maybeSingle<JobSubmission>(),
  )
}

export async function getJobSubmissionJd(
  id: string,
): Promise<Pick<JobSubmissionMaterial, 'jdText' | 'jdUpdatedAt'>> {
  const message = '无法读取 JD 副本，请重试'

  const data = await readSubmission<{
    jd_text: string | null
    jd_updated_at: string | null
  }>(
    (owner) =>
      supabase
        .from('job_submissions')
        .select('jd_text,jd_updated_at')
        .eq('id', id)
        .eq('user_id', owner)
        .single(),
    message,
  )

  if (!data) throw trackerProcessError({ message })

  return { jdText: data.jd_text, jdUpdatedAt: data.jd_updated_at }
}

export async function listJobSubmissionRevisions(
  id: string,
): Promise<SubmissionRevision[]> {
  const data = await readSubmission(
    (owner) =>
      supabase
        .from('job_submission_revisions')
        .select('id,submission_id,created_at,reason')
        .eq('submission_id', id)
        .eq('user_id', owner)
        .order('created_at', { ascending: false }),
    '无法读取更正历史，请重试',
  )

  if (!Array.isArray(data))
    throw trackerProcessError('无法读取更正历史，请重试')

  return data
}
