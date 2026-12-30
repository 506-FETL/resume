import { trackerBusinessDate } from '@/modules/tracker/contracts/follow-up'
import type { SubmissionFormProps } from './types'
import type {
  JobSubmission,
  SubmissionMaterialKind,
} from '@/modules/tracker/contracts/submissions'
import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION } from '@/lib/motion'
import { openSubmission } from '@/flows/tracker/submission'
import type { SubmissionResult } from '@/modules/tracker/application/commands/submission-session'
import { useTrackerResumeName } from '../../../lib/resume-resources'
import useTrackerStore from '../../../store'

export function useSubmissionForm(props: SubmissionFormProps) {
  const { jobId, correctingRecord, onClose } = props
  const correcting = Boolean(correctingRecord)
  const [session] = useState(() => openSubmission(props))

  const reduce = useReducedMotion()
  const returnFocusRef = useRef(document.activeElement)
  const [open, setOpen] = useState(true)

  const close = () => setOpen(false)

  useEffect(() => {
    if (open) return

    const timer = setTimeout(onClose, reduce ? 0 : DURATION.base * 1000)

    return () => clearTimeout(timer)
  }, [open, onClose, reduce])

  const job = useTrackerStore((state) =>
    state.jobs.find((row) => row.id === jobId),
  )

  const [kind, setKind] = useState<SubmissionMaterialKind>(
    correcting ? 'platform' : 'pending',
  )

  const [resumeId, setResumeId] = useState(job?.resume_id ?? '')
  const [pickedName, setPickedName] = useState('')
  const [versionId, setVersionId] = useState('')

  const name = useTrackerResumeName(
    resumeId,
    kind === 'platform' && !pickedName,
  )

  const [file, setFile] = useState<File>()

  const [date, setDate] = useState(() =>
    job?.status === 'saved'
      ? trackerBusinessDate(new Date())
      : (job?.stage_details.find((detail) => detail.stage === 'applied')
          ?.start_date ?? ''),
  )

  const [channel, setChannel] = useState('')
  const [note, setNote] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [issue, setIssue] = useState<'uncertain' | 'revision-conflict' | null>(
    null,
  )

  const [savedRecord, setSavedRecord] = useState<JobSubmission | null>(null)

  const run = async (command: () => Promise<SubmissionResult>) => {
    if (!job || busy) return

    setBusy(true)
    setError(null)

    try {
      const result = await command()

      if (result.kind === 'stale') return

      setIssue(
        result.kind === 'uncertain' || result.kind === 'revision-conflict'
          ? result.kind
          : null,
      )

      if ('record' in result) setSavedRecord(result.record)
      if (result.kind === 'saved') close()
      else setError(result.message)
    } finally {
      setBusy(false)
    }
  }

  const save = () =>
    run(() =>
      session.save({
        kind,
        resumeId,
        versionId,
        file,
        date,
        channel,
        note,
        reason,
      }),
    )

  return {
    correcting,
    reduce,
    returnFocusRef,
    open,
    close,
    job,
    resumeName: pickedName || name.data,
    kind,
    setKind: (next: SubmissionMaterialKind) => {
      setVersionId('')
      setKind(next)
    },
    resumeId,
    pickResume: (option: { value: string; label: string }) => {
      setResumeId(option.value)
      setPickedName(option.label)
      setVersionId('')
    },
    versionId,
    setVersionId,
    file,
    setFile,
    date,
    setDate,
    channel,
    setChannel,
    note,
    setNote,
    reason,
    setReason,
    busy,
    error,
    setError,
    uncertain: issue === 'uncertain',
    revisionConflict: issue === 'revision-conflict',
    savedRecord,
    refreshSaved: () => run(session.refresh),
    save,
    query: () => run(session.query),
  }
}
