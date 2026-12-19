import type { ComponentProps } from 'react'
import type { AddJobFormData } from './types'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useShallow } from 'zustand/react/shallow'
import type { Drawer } from '@/components/ui/drawer'
import { useIsMobile } from '@/hooks/use-mobile'
import { createCompany } from '@/lib/supabase/resume/company/mutations'
import { extractJobProfile } from '@/lib/supabase/resume/job-profile'
import {
  assertTrackerAccountScope,
  createTrackerAccountGuard,
  getTrackerAccountScope,
  isTrackerAccountScopeCurrent,
} from '@/features/tracker/account-scope'
import useTrackerStore, { getTrackerConflictAction } from '../../../store'
import { getTrackerErrorMessage } from '../../../utils'
import { readCompanyMembers } from '@/features/tracker/company-reads'
import { INITIAL_FORM_DATA } from './types'
import { buildJobPayload, validateAddJobForm } from './utils'

export function useAddJob(inline = false) {
  const scope = getTrackerAccountScope()

  const {
    addDrawerOpen,
    closeAddDrawer,
    prependJob,
    referralSourceId,
    addInitialStatus,
  } = useTrackerStore(
    useShallow((state) => ({
      addDrawerOpen: state.addDrawerOpen,
      closeAddDrawer: state.closeAddDrawer,
      prependJob: state.prependJob,
      referralSourceId: state.referralSourceId,
      addInitialStatus: state.addInitialStatus,
    })),
  )

  const isMobile = useIsMobile()
  const [formData, setFormData] = useState<AddJobFormData>(INITIAL_FORM_DATA)

  const [submitting, setSubmitting] = useState(false)
  const [pendingTerminal, setPendingTerminal] = useState(false)
  const [duplicateId, setDuplicateId] = useState<string | null>(null)
  const [extracting, setExtracting] = useState(false)
  const [extractError, setExtractError] = useState<string | null>(null)
  const extractRef = useRef<AbortController | null>(null)
  const fieldVersionsRef = useRef<Record<string, number>>({})
  const createButtonRef = useRef<HTMLButtonElement>(null)

  // 延迟加载的表单会常驻，每次从列头进入都在首帧前重置，退出时保留原值。
  useLayoutEffect(() => {
    if (inline || !addDrawerOpen) return

    const source =
      referralSourceId &&
      useTrackerStore.getState().jobs.find((job) => job.id === referralSourceId)

    setExtractError(null)

    setFormData({
      ...INITIAL_FORM_DATA,
      status: addInitialStatus,
      ...(source && {
        company: source.company,
        companyConfirmed: true,
        tracker_company_id: source.tracker_company_id,
        referred_from_job_id: source.id,
      }),
    })
  }, [inline, addDrawerOpen, referralSourceId, addInitialStatus])

  useEffect(() => {
    if (!inline && !addDrawerOpen) {
      extractRef.current?.abort()
      setExtracting(false)
    }

    return () => extractRef.current?.abort()
  }, [inline, addDrawerOpen, scope])

  const handleChange = (field: keyof AddJobFormData, value: string) => {
    fieldVersionsRef.current[field] = (fieldVersionsRef.current[field] ?? 0) + 1

    if (field === 'jd_text') {
      extractRef.current?.abort()
      setExtracting(false)
    }

    setFormData((prev) => ({ ...prev, [field]: value }))
  }

  const extract = async () => {
    extractRef.current?.abort()

    const controller = new AbortController()
    const versions = { ...fieldVersionsRef.current }

    extractRef.current = controller
    setExtracting(true)
    setExtractError(null)

    try {
      const profile = await extractJobProfile(
        formData.jd_text,
        controller.signal,
      )

      if (controller.signal.aborted || !isTrackerAccountScopeCurrent(scope))
        return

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
            fieldVersionsRef.current[field] === versions[field]
          )
            next[field] = profile[field]
        }

        const salary = profile.salary?.match(
          /^(\d+(?:\.\d+)?)\s*[kK](?:\s*[-~～至]\s*(\d+(?:\.\d+)?)\s*[kK])?/,
        )

        if (salary && fieldVersionsRef.current.salaryMin === versions.salaryMin)
          next.salaryMin = salary[1]
        if (
          salary?.[2] &&
          fieldVersionsRef.current.salaryMax === versions.salaryMax
        )
          next.salaryMax = salary[2]

        return next
      })
    } catch (error) {
      if (!controller.signal.aborted && isTrackerAccountScopeCurrent(scope))
        setExtractError(getTrackerErrorMessage(error))
    } finally {
      if (
        extractRef.current === controller &&
        isTrackerAccountScopeCurrent(scope)
      )
        setExtracting(false)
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
    fieldVersionsRef.current.company =
      (fieldVersionsRef.current.company ?? 0) + 1

    setFormData((current) => ({
      ...current,
      tracker_company_id: id,
      company: name,
      companyConfirmed: confirmed,
    }))
  }

  const submitJob = async () => {
    setSubmitting(true)

    try {
      assertTrackerAccountScope(scope)

      const newJob = await createCompany(
        buildJobPayload({
          ...formData,
          status: formData.status === 'applied' ? 'saved' : formData.status,
        }),
        createTrackerAccountGuard(scope),
      )

      prependJob(newJob, scope)
      closeAddDrawer()
      toast.success('已添加职位')

      if (inline) setFormData(INITIAL_FORM_DATA)

      if (formData.status === 'applied') {
        useTrackerStore.getState().openJobDrawer(newJob)
        useTrackerStore.getState().requestSubmission(newJob.id)
      }
    } catch (error) {
      if (!isTrackerAccountScopeCurrent(scope)) return

      console.error('Failed to add job:', error)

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

    if (formData.tracker_company_id) {
      setSubmitting(true)

      try {
        const members = await readCompanyMembers(formData.tracker_company_id)

        assertTrackerAccountScope(scope)

        const duplicate = members.find(
          (row) =>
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
        if (isTrackerAccountScopeCurrent(scope))
          toast.error('检查已有岗位失败', {
            description: getTrackerErrorMessage(error),
          })

        return
      } finally {
        if (isTrackerAccountScopeCurrent(scope)) setSubmitting(false)
      }
    }

    if (formData.status === 'offer' || formData.status === 'rejected') {
      setPendingTerminal(true)

      return
    }

    await submitJob()
  }

  const handleOpenChange = (
    open: boolean,
    details?: Parameters<
      NonNullable<ComponentProps<typeof Drawer>['onOpenChange']>
    >[1],
  ) => {
    // 手机端 Base UI 抽屉不在 Radix 确认框的浮层树里；取消确认不能关闭表单。
    if (
      !open &&
      (pendingTerminal ||
        duplicateId !== null ||
        (details?.reason === 'escape-key' &&
          details.event.target instanceof Element &&
          details.event.target.closest(
            '[role="alertdialog"], [role="listbox"], [data-slot="popover-content"]',
          )))
    ) {
      details?.cancel()

      return
    }
    if (!open) closeAddDrawer()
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
    handleCancel: closeAddDrawer,
    handleOpenChange,
  }
}
