import type {
  JobSubmission,
  SubmissionTarget,
} from '@/modules/tracker/contracts/submissions'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { useQuery } from '@tanstack/react-query'
import {
  submissionsQuery,
  submissionMaterialQuery,
  submissionHistoryQuery,
} from '@/modules/tracker/store/submissions'
import { useRef, useState } from 'react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import useUserStore from '@/modules/identity/store'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'

export function useSubmissionList(jobId: string, compact: boolean) {
  const reduce = useReducedMotion()
  const owner = useUserStore((s) => s.currentUser?.id ?? null)
  const resource = useQuery(submissionsQuery(owner, jobId))
  const sectionRef = useRef<HTMLElement>(null)
  const editTriggerRef = useRef<HTMLButtonElement>(null)
  const historyTriggerRef = useRef<HTMLButtonElement>(null)

  const [viewing, setViewing] = useState<{
    record: JobSubmission
    revisionId?: string
  } | null>(null)

  const [formTarget, setFormTarget] = useState<SubmissionTarget | null>(null)

  const [details, setDetails] = useState<JobSubmission | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)

  const readError = resource.error
    ? getTrackerErrorMessage(resource.error)
    : null

  const primary = resource.data
  const primaryId = primary?.id

  const historyQuery = useQuery({
    ...submissionHistoryQuery(owner, primaryId ?? ''),
    enabled: Boolean(owner && !compact && primaryId && historyOpen),
  })

  const history = historyQuery.data

  const historyError = historyQuery.error
    ? getTrackerErrorMessage(historyQuery.error)
    : null

  function openMaterial(target: typeof viewing) {
    if (target)
      client.prefetchQuery(
        submissionMaterialQuery(owner, target.record.id, target.revisionId),
      )

    setViewing(target)
  }

  return {
    reduce,
    resource,
    sectionRef,
    editTriggerRef,
    historyTriggerRef,
    viewing,
    setViewing: openMaterial,
    formTarget,
    setFormTarget,
    details,
    setDetails,
    historyOpen,
    setHistoryOpen,
    readError,
    retryHistory: historyQuery.refetch,
    primary,
    history,
    historyError,
  }
}
