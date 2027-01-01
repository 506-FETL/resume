import { isTerminalStatus } from '@/modules/tracker/domain/process/status'
import { startJobWorkflow } from '@/modules/tracker/domain/process/workflow'
import type { AddJobFormData } from './types'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useShallow } from 'zustand/react/shallow'
import { useIsMobile } from '@/hooks/viewport/use-mobile'
import {
  createCompany,
  extractJobProfile,
} from '@/modules/tracker/adapters/jobs-service'
import { reportWorkflowDialogFailure } from '../../../store/conflict'
import useTrackerStore, { getTrackerConflictAction } from '../../../store'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'
import { readCompanyMembers } from '@/modules/tracker/store/company-reads'
import { INITIAL_FORM_DATA } from './types'
import { buildJobPayload, validateAddJobForm } from './utils'
import { parseSalaryRange, salaryRangeError } from '../salary'

export function useAddJob(inline = false) {
  const { addDrawerOpen, closeAddDrawer, prependJob, referralSourceId } =
    useTrackerStore(
      useShallow((state) => ({
        addDrawerOpen: state.addDrawerOpen,
        closeAddDrawer: state.closeAddDrawer,
        prependJob: state.prependJob,
        referralSourceId: state.referralSourceId,
      })),
    )

  const isMobile = useIsMobile()
  const [formData, setFormData] = useState<AddJobFormData>(INITIAL_FORM_DATA)

  const [submitting, setSubmitting] = useState(false)
  const [jobId, setJobId] = useState(() => crypto.randomUUID())
  const [pendingTerminal, setPendingTerminal] = useState(false)
  const [duplicateId, setDuplicateId] = useState<string | null>(null)
  const [extracting, setExtracting] = useState(false)
  const [extractError, setExtractError] = useState<string | null>(null)
  const extractRef = useRef<AbortController | null>(null)
  const createButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!addDrawerOpen || !referralSourceId) return

    const source = useTrackerStore.getState().findJob(referralSourceId)

    if (source)
      setFormData({
        ...INITIAL_FORM_DATA,
        company: source.company,
        companyConfirmed: true,
        tracker_company_id: source.tracker_company_id,
        referred_from_job_id: source.id,
      })
  }, [addDrawerOpen, referralSourceId])

  useEffect(() => {
    if (!inline && !addDrawerOpen) {
      extractRef.current?.abort()
      setExtracting(false)
    }

    return () => extractRef.current?.abort()
  }, [inline, addDrawerOpen])

  const handleChange = (field: keyof AddJobFormData, value: string) => {
    if (field === 'jd_text') {
      extractRef.current?.abort()
      setExtracting(false)
    }

    setFormData((prev) => ({ ...prev, [field]: value }))
  }

  const extract = async () => {
    extractRef.current?.abort()

    const controller = new AbortController()

    extractRef.current = controller
    setExtracting(true)
    setExtractError(null)

    try {
      const profile = await extractJobProfile(
        formData.jd_text,
        controller.signal,
      )

      if (controller.signal.aborted) return

      setFormData((current) => {
        const next = { ...current }

        for (const field of [
          'company',
          'position',
          'location',
          'source',
        ] as const) {
          if (
            profile[field] &&
            (field !== 'company' || !current.companyConfirmed) &&
            !current[field]
          )
            next[field] = profile[field]
        }

        const salary = parseSalaryRange(profile.salary)

        if (!current.salaryMin) next.salaryMin = salary.salaryMin
        if (!current.salaryMax) next.salaryMax = salary.salaryMax

        return next
      })
    } catch (error) {
      if (!controller.signal.aborted)
        setExtractError(getTrackerErrorMessage(error))
    } finally {
      if (extractRef.current === controller) setExtracting(false)
    }
  }

  const handleResumeChange = (resumeId: string | null) => {
    setFormData((prev) => ({ ...prev, resume_id: resumeId }))
  }

  const handleCompanyChange = (
    id: string | null,
    name: string,
    confirmed: boolean,
  ) => {
    setFormData((current) => ({
      ...current,
      tracker_company_id: id,
      company: name,
      companyConfirmed: confirmed,
    }))
  }

  const resetForm = () => {
    setJobId(crypto.randomUUID())
    setFormData(INITIAL_FORM_DATA)
  }

  const submitJob = async () => {
    setSubmitting(true)

    try {
      const { workflow, needsSubmission } = startJobWorkflow(formData.status)

      const newJob = await createCompany(
        buildJobPayload(formData, workflow),
        jobId,
      )

      prependJob(newJob)
      closeAddDrawer()
      toast.success('已添加职位')
      resetForm()

      if (needsSubmission) {
        useTrackerStore.getState().openJobDrawer(newJob)

        useTrackerStore
          .getState()
          .requestSubmission(newJob.id)
          .catch(reportWorkflowDialogFailure)
      }
    } catch (error) {
      toast.error('添加失败', {
        description: getTrackerErrorMessage(error),
        action: getTrackerConflictAction(error, closeAddDrawer),
      })
    } finally {
      setSubmitting(false)
    }
  }

  const handleSubmit = async () => {
    if (!validateAddJobForm(formData)) {
      const field = formData.position.trim() ? 'company' : 'position'

      document.getElementById(field)?.focus()

      return
    }

    const salaryError = salaryRangeError(formData)

    if (salaryError) {
      toast.error(salaryError)

      return
    }

    if (formData.tracker_company_id) {
      setSubmitting(true)

      try {
        const members = await readCompanyMembers(formData.tracker_company_id)

        const duplicate = members.find(
          (row) =>
            row.id !== jobId &&
            (row.recruitment_batch ?? '').trim() ===
              formData.recruitment_batch.trim() &&
            row.position.trim().toLocaleLowerCase() ===
              formData.position.trim().toLocaleLowerCase(),
        )

        if (duplicate) {
          setDuplicateId(duplicate.id)

          return
        }
      } catch (error) {
        toast.error('检查已有岗位失败', {
          description: getTrackerErrorMessage(error),
        })

        return
      } finally {
        setSubmitting(false)
      }
    }

    if (isTerminalStatus(formData.status)) {
      setPendingTerminal(true)

      return
    }

    await submitJob()
  }

  const handleCancel = () => {
    resetForm()
    closeAddDrawer()
  }

  const handleOpenChange = (open: boolean) => {
    if (!open && !submitting && !pendingTerminal && duplicateId === null)
      handleCancel()
  }

  return {
    addDrawerOpen,
    closeAddDrawer,
    isMobile,
    formData,
    submitting,
    pendingTerminal,
    setPendingTerminal,
    duplicateId,
    setDuplicateId,
    extracting,
    extractError,
    createButtonRef,
    handleChange,
    extract,
    handleResumeChange,
    handleCompanyChange,
    submitJob,
    handleSubmit,
    handleCancel,
    handleOpenChange,
  }
}
