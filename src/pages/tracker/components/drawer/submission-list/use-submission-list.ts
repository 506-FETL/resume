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
import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { resolveJobSubmission } from '@/modules/tracker/adapters/material-service'
import {
  createTrackerAccountGuard,
  getTrackerAccountScope,
  isTrackerAccountScopeCurrent,
} from '@/modules/tracker/store/account-scope'
import useTrackerStore from '../../../store'
import { usePendingSubmissions } from '../../../store/pending-submissions'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'

export function useSubmissionList(jobId: string, compact: boolean) {
  const reduce = useReducedMotion()
  const account = useTrackerStore((state) => state.accountScope)
  const resource = useQuery(submissionsQuery(account, jobId))
  const sectionRef = useRef<HTMLElement>(null)
  const editTriggerRef = useRef<HTMLButtonElement>(null)
  const historyTriggerRef = useRef<HTMLButtonElement>(null)
  const legacyTriggerRef = useRef<HTMLButtonElement>(null)

  const [viewing, setViewing] = useState<{
    record: JobSubmission
    revisionId?: string
  } | null>(null)

  const pending = usePendingSubmissions((state) => state[jobId])
  const [formTarget, setFormTarget] = useState<SubmissionTarget | null>(null)

  const [details, setDetails] = useState<JobSubmission | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [legacyOpen, setLegacyOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const readError = resource.error
    ? getTrackerErrorMessage(resource.error)
    : null

  const data = resource.data
  const primary = data?.kind === 'ready' ? data.primary : null
  const legacy = data && data.kind !== 'none' ? data.legacy : []
  const rows = !data ? null : primary ? [primary, ...legacy] : legacy
  const primaryId = primary?.id

  useEffect(() => {
    if (!primary || !pending?.session.acceptListed(primary)) return

    usePendingSubmissions.setState({ [jobId]: undefined })

    pending.session.refresh().then((result) => {
      if (result.kind === 'refresh-required') setError(result.message)
    })
  }, [jobId, pending, primary])

  const historyQuery = useQuery({
    ...submissionHistoryQuery(account, primaryId ?? ''),
    enabled: Boolean(account.userId && !compact && primaryId && historyOpen),
  })

  const history = historyQuery.data

  const historyError = historyQuery.error
    ? getTrackerErrorMessage(historyQuery.error)
    : null

  const choose = async (row: JobSubmission) => {
    const scope = getTrackerAccountScope()
    let confirmed = row.is_primary

    sectionRef.current?.focus({ preventScroll: true })
    setBusy(true)
    setError(null)

    try {
      if (!confirmed) {
        const saved = await resolveJobSubmission(
          jobId,
          row.id,
          createTrackerAccountGuard(scope),
        )

        if (!isTrackerAccountScopeCurrent(scope)) return

        useTrackerStore.getState().notifySubmissionChanged(saved)
        confirmed = true
      }

      if (!isTrackerAccountScopeCurrent(scope)) return

      await useTrackerStore.getState().refreshSubmissionJob(jobId)
    } catch (cause) {
      if (isTrackerAccountScopeCurrent(scope))
        setError(
          confirmed
            ? `投递已选定，但职位进度读取失败：${getTrackerErrorMessage(cause)}。`
            : getTrackerErrorMessage(cause),
        )
    } finally {
      if (isTrackerAccountScopeCurrent(scope)) setBusy(false)
    }
  }

  function openMaterial(target: typeof viewing) {
    if (target)
      client.prefetchQuery(
        submissionMaterialQuery(account, target.record.id, target.revisionId),
      )

    setViewing(target)
  }

  return {
    reduce,
    resource,
    sectionRef,
    editTriggerRef,
    historyTriggerRef,
    legacyTriggerRef,
    viewing,
    setViewing: openMaterial,
    pending,
    formTarget,
    setFormTarget,
    details,
    setDetails,
    historyOpen,
    setHistoryOpen,
    legacyOpen,
    setLegacyOpen,
    busy,
    error,
    readError,
    retryHistory: historyQuery.refetch,
    primary,
    legacy,
    rows,
    history,
    historyError,
    choose,
  }
}
