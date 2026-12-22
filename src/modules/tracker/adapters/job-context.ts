import type { ResumeType } from '@/modules/resume/contracts/snapshot'
import type { JobContext } from '../contracts/job-reference'
import type { JobContextRepository } from '../application/job-context'
import supabase from '@/lib/transport/supabase/client'
import { trackerProcessError } from './tracker-companies'

interface JobContextRow {
  id: string
  user_id: string
  company: string
  position: string
  jd_text?: string | null
  resume_id: string | null
  resume: { type: ResumeType; display_name: string | null } | null
}

const JOB_REFERENCE_FIELDS =
  'id,user_id,company,position,resume_id,resume:resume_config!company_resume_id_fkey(type,display_name)'

const JOB_CONTEXT_FIELDS = `${JOB_REFERENCE_FIELDS},jd_text`

function toJobContext(job: JobContextRow): JobContext {
  if (job.resume_id && !job.resume)
    throw new Error('准备中的简历不可用，请返回岗位重新选择')

  return {
    id: job.id,
    userId: job.user_id,
    company: job.company,
    position: job.position,
    jdText: job.jd_text === undefined ? undefined : (job.jd_text ?? ''),
    resumeId: job.resume_id,
    resumeType: job.resume?.type ?? null,
    resumeName: job.resume?.display_name ?? null,
  }
}

export const jobContextRepository: JobContextRepository = {
  async read(owner, jobId, includeDescription, signal) {
    const query = supabase
      .from('company')
      .select(includeDescription ? JOB_CONTEXT_FIELDS : JOB_REFERENCE_FIELDS)
      .eq('id', jobId)
      .eq('user_id', owner)
      .eq('resume.user_id', owner)

    const { data, error } = await (
      signal ? query.abortSignal(signal) : query
    ).single<JobContextRow>()

    return error || !data ? null : toJobContext(data)
  },
  async ownsResume(owner, resumeId) {
    const { data, error } = await supabase
      .from('resume_config')
      .select('resume_id')
      .eq('resume_id', resumeId)
      .eq('user_id', owner)
      .single()

    return !error && Boolean(data)
  },
  async bind(owner, jobId, resumeId) {
    const { data, error } = await supabase
      .from('company')
      .update({ resume_id: resumeId })
      .eq('id', jobId)
      .eq('user_id', owner)
      .select(JOB_CONTEXT_FIELDS)
      .eq('resume.user_id', owner)
      .single<JobContextRow>()

    if (error?.code === 'PGRST116') return null
    if (error) throw trackerProcessError(error)

    return data && toJobContext(data)
  },
  async description(owner, jobId, resumeId) {
    const { data, error } = await supabase
      .from('company')
      .select('jd_text')
      .eq('id', jobId)
      .eq('user_id', owner)
      .eq('resume_id', resumeId)
      .single()

    return error || !data ? null : (data.jd_text ?? '')
  },
}
