import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useShallow } from 'zustand/react/shallow'
import type { AddJobFormData, JobApplication } from '@/features/tracker/types'
import {
  assertTrackerAccountScope,
  getTrackerAccountScope,
  isTrackerAccountScopeCurrent,
  isTrackerAccountScopeError,
} from '@/features/tracker/account-scope'
import supabase from '@/lib/supabase/client'
import useTrackerStore, { getTrackerConflictAction } from '../../../store'
import { getTrackerErrorMessage } from '../../../utils'
import { useJobProfile } from '../job-editor/use-job-profile'

function initialValues(job: JobApplication): AddJobFormData {
  return {
    tracker_company_id: job.tracker_company_id,
    company: job.company,
    company_logo: job.company_logo ?? '',
    companyConfirmed: true,
    status: job.status,
    referred_from_job_id: job.referred_from_job_id,
    recruitment_batch: job.recruitment_batch ?? '',
    position: job.position,
    location: job.location ?? '',
    salary: job.salary ?? '',
    salaryMin: '',
    salaryMax: '',
    job_url: job.job_url ?? '',
    jd_text: job.jd_text ?? '',
    source: job.source ?? '',
    resume_id: job.resume_id,
  }
}

function changedFields(initial: AddJobFormData, data: AddJobFormData) {
  const patch: Partial<JobApplication> = {}

  if (initial.position !== data.position) patch.position = data.position.trim()
  if (initial.location !== data.location) patch.location = data.location.trim()
  if (initial.resume_id !== data.resume_id) patch.resume_id = data.resume_id

  for (const key of [
    'recruitment_batch',
    'salary',
    'job_url',
    'jd_text',
    'source',
  ] as const) {
    if (initial[key] !== data[key]) patch[key] = data[key]?.trim() || null
  }

  return patch
}

export function useEditJob(selectedJob: JobApplication, onCancel: () => void) {
  const { saveJobFields, reassignCompany, referralSource } = useTrackerStore(
    useShallow((state) => ({
      saveJobFields: state.saveJobFields,
      reassignCompany: state.reassignCompany,
      referralSource: state.jobs.find(
        (job) => job.id === selectedJob.referred_from_job_id,
      )?.position,
    })),
  )

  const referralId = selectedJob.referred_from_job_id
  const owner = selectedJob.user_id
  const [remotePosition, setRemotePosition] = useState('')

  useEffect(() => {
    setRemotePosition('')

    if (!referralId || !owner || referralSource) return

    let active = true

    supabase
      .from('company')
      .select('position')
      .eq('id', referralId)
      .eq('user_id', owner)
      .maybeSingle()
      .then(({ data }) => {
        if (active && data) setRemotePosition(data.position)
      })

    return () => {
      active = false
    }
  }, [referralId, owner, referralSource])

  const [initial] = useState(() => initialValues(selectedJob))
  const [formData, setFormData] = useState(initial)
  const [submitting, setSubmitting] = useState(false)
  const profile = useJobProfile(formData, setFormData)
  const mountedRef = useRef(false)

  useEffect(() => {
    mountedRef.current = true

    return () => {
      mountedRef.current = false
    }
  }, [])

  const handleCancel = () => {
    if (mountedRef.current) onCancel()
  }

  const handleSubmit = async () => {
    const company = formData.tracker_company_id

    if (
      submitting ||
      profile.extracting ||
      !company ||
      !formData.position.trim()
    )
      return

    const scope = getTrackerAccountScope()
    const patch = changedFields(initial, formData)

    setSubmitting(true)

    try {
      if (
        company !== initial.tracker_company_id &&
        company !== selectedJob.tracker_company_id
      )
        await reassignCompany(selectedJob.id, company)

      assertTrackerAccountScope(scope)

      if (Object.keys(patch).length) await saveJobFields(selectedJob.id, patch)

      if (isTrackerAccountScopeCurrent(scope)) handleCancel()
    } catch (error) {
      if (
        isTrackerAccountScopeError(error) ||
        !isTrackerAccountScopeCurrent(scope)
      )
        return

      toast.error('更新失败', {
        description: getTrackerErrorMessage(error),
        action: getTrackerConflictAction(error, handleCancel),
      })
    } finally {
      setSubmitting(false)
    }
  }

  return {
    ...profile,
    mode: 'edit' as const,
    formData: { ...formData, status: selectedJob.status },
    referralPosition: referralSource || remotePosition,
    submitting,
    handleSubmit,
    handleCancel,
  }
}
