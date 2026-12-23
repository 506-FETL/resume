import type {
  JobSubmission,
  JobSubmissionMaterial,
  SubmissionRevision,
  JobSubmissionState,
} from '../../contracts/submissions'
import supabase from '@/lib/transport/supabase/client'
import { submissionState } from '../../domain/process/submissions'
import type { TrackerRequestGuard } from '../../contracts/account'
import { trackerProcessError } from '../process-error'
import { submissionOwner } from './owner'

const SUMMARY_FIELDS =
  'id,user_id,job_id,is_primary,submitted_on,channel,note,created_at,supplemented_at,jd_updated_at,material_kind,resume_id,version_id,file_name,file_mime,file_size'

interface SubmissionResponse<T> {
  data: T | null
  error: { message: string; code: string } | null
  status: number
}

async function readSubmission<T>(
  assertUser: TrackerRequestGuard | undefined,
  query: (owner: string) => PromiseLike<SubmissionResponse<T>>,
  message?: string,
) {
  const owner = await submissionOwner(assertUser)
  let response: SubmissionResponse<T>

  try {
    response = await query(owner)
  } catch (cause) {
    assertUser?.(owner)

    throw trackerProcessError(cause, undefined, message)
  }

  assertUser?.(owner)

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

export async function listJobSubmissions(
  jobId: string,
  assertUser?: TrackerRequestGuard,
): Promise<JobSubmission[]> {
  const data = await readSubmission(assertUser, (owner) =>
    supabase
      .from('job_submissions')
      .select(SUMMARY_FIELDS)
      .eq('job_id', jobId)
      .eq('user_id', owner)
      .order('created_at', { ascending: false }),
  )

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
  const message = '无法读取 JD 副本，请重试'

  const data = await readSubmission<{
    jd_text: string | null
    jd_updated_at: string | null
  }>(
    assertUser,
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
  assertUser?: TrackerRequestGuard,
): Promise<SubmissionRevision[]> {
  const data = await readSubmission(
    assertUser,
    (owner) =>
      supabase
        .from('job_submission_revisions')
        .select('id,submission_id,created_at,reason')
        .eq('submission_id', id)
        .eq('user_id', owner)
        .order('created_at', { ascending: false }),
    '无法读取更正历史，请重试',
  )

  return data ?? []
}
