import { useEffect, useRef, useState } from 'react'
import type { AddJobFormData } from '@/modules/tracker/contracts/jobs'
import {
  getTrackerAccountScope,
  isTrackerAccountScopeCurrent,
} from '@/store/tracker/account-scope'
import { extractJobProfile } from '@/composition/tracker/creation'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'
import { fillJobProfile, salaryParts } from './job-profile'

export function useJobProfile(
  formData: AddJobFormData,
  setFormData: (update: (current: AddJobFormData) => AddJobFormData) => void,
  active = true,
) {
  const scope = getTrackerAccountScope()
  const [extracting, setExtracting] = useState(false)
  const [extracted, setExtracted] = useState(false)
  const [extractError, setExtractError] = useState<string | null>(null)
  const extractRef = useRef<AbortController | null>(null)
  const fieldVersionsRef = useRef<Record<string, number>>({})

  useEffect(() => {
    if (!active) {
      extractRef.current?.abort()
      setExtracting(false)
      setExtractError(null)
      setExtracted(false)
    }

    return () => extractRef.current?.abort()
  }, [active, scope])

  const handleChange = (field: keyof AddJobFormData, value: string) => {
    fieldVersionsRef.current[field] = (fieldVersionsRef.current[field] ?? 0) + 1

    if (field === 'jd_text') {
      extractRef.current?.abort()
      setExtracting(false)
      setExtractError(null)
      setExtracted(false)
    }

    setFormData((prev) => ({
      ...prev,
      [field]: value,
      ...(field === 'salary' && salaryParts(value)),
      ...((field === 'salaryMin' || field === 'salaryMax') && {
        salary: undefined,
      }),
    }))
  }

  const extract = async () => {
    extractRef.current?.abort()

    const controller = new AbortController()
    const versions = { ...fieldVersionsRef.current }

    extractRef.current = controller
    setExtracting(true)
    setExtracted(false)
    setExtractError(null)

    try {
      const profile = await extractJobProfile(
        formData.jd_text,
        controller.signal,
      )

      if (controller.signal.aborted || !isTrackerAccountScopeCurrent(scope))
        return

      setFormData((current) =>
        fillJobProfile(
          current,
          profile,
          (key) => fieldVersionsRef.current[key] !== versions[key],
        ),
      )

      setExtracted(true)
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

  const handleResumeChange = (resumeId: string | null, label?: string) => {
    setFormData((prev) => ({
      ...prev,
      resume_id: resumeId,
      resumeLabel: label,
    }))
  }

  const handleCompanyChange = (
    id: string | null,
    name: string,
    confirmed: boolean,
    logo?: string | null,
  ) => {
    fieldVersionsRef.current.company =
      (fieldVersionsRef.current.company ?? 0) + 1

    setFormData((current) => ({
      ...current,
      tracker_company_id: id,
      company: name,
      companyConfirmed: confirmed,
      company_logo:
        logo ??
        (current.company === name && current.tracker_company_id === id
          ? current.company_logo
          : ''),
    }))
  }

  return {
    formData,
    extracting,
    extracted,
    extractError,
    handleChange,
    extract,
    handleResumeChange,
    handleCompanyChange,
  }
}
