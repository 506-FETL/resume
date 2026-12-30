import { trackerBusinessDate } from '@/modules/tracker/contracts/follow-up'
import type { SubmissionFormProps } from './types'
import type {
  JobSubmission,
  SubmissionMaterialKind,
} from '@/modules/tracker/contracts/submissions'
import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION } from '@/lib/motion'
import { openSubmission } from '@/modules/tracker/flows/submission'
import type { SubmissionResult } from '@/modules/tracker/application/commands/submission-session'
import {
  usePendingSubmissions,
  type FormDraft,
} from '../../../store/pending-submissions'
import type { TrackerOption } from '../../../lib/use-tracker-options'
import { useTrackerResumeName } from '../../../lib/resume-resources'
import useTrackerStore from '../../../store'

export function useSubmissionForm({ onClose, ...target }: SubmissionFormProps) {
  const { jobId, correctingRecord } = target
  const correcting = Boolean(correctingRecord)

  const [previous] = useState(() => {
    const pending = usePendingSubmissions.getState()[jobId]

    return pending?.target.correctingRecord?.id === correctingRecord?.id
      ? pending
      : undefined
  })

  const [session] = useState(() => previous?.session ?? openSubmission(target))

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

  const [draft, setDraft] = useState<FormDraft>(
    () =>
      previous?.draft ?? {
        kind: correcting ? 'platform' : 'pending',
        resumeId: job?.resume_id ?? '',
        pickedName: '',
        date: trackerBusinessDate(new Date()),
        channel: '',
        note: '',
        reason: '',
      },
  )

  const update = (fields: Partial<FormDraft>) =>
    setDraft((current) => ({ ...current, ...fields }))

  const name = useTrackerResumeName(
    draft.resumeId,
    draft.kind === 'platform' && !draft.pickedName,
  )

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(previous?.message ?? null)

  const [issue, setIssue] = useState<'uncertain' | 'revision-conflict' | null>(
    previous ? 'uncertain' : null,
  )

  const [savedRecord, setSavedRecord] = useState<JobSubmission | null>(null)

  const run = async (command: () => Promise<SubmissionResult>) => {
    if (!job || busy) return

    setBusy(true)
    setError(null)

    try {
      const result = await command()

      if (result.kind === 'stale') return

      usePendingSubmissions.setState({
        [jobId]:
          result.kind === 'uncertain'
            ? {
                target: previous?.target ?? target,
                session,
                draft,
                message: result.message,
              }
            : undefined,
      })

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

  return {
    ...draft,
    correcting,
    reduce,
    returnFocusRef,
    open,
    close,
    job,
    resumeName: draft.pickedName || name.data,
    setKind: (kind: SubmissionMaterialKind) =>
      update({ kind, version: undefined }),
    pickResume: (option: TrackerOption) =>
      update({
        resumeId: option.value,
        pickedName: option.label,
        version: undefined,
      }),
    pickVersion: (version: TrackerOption) => update({ version }),
    setFile: (file?: File) => update({ file }),
    setDate: (date: string) => update({ date }),
    setChannel: (channel: string) => update({ channel }),
    setNote: (note: string) => update({ note }),
    setReason: (reason: string) => update({ reason }),
    busy,
    error,
    setError,
    uncertain: issue === 'uncertain',
    revisionConflict: issue === 'revision-conflict',
    savedRecord,
    refreshSaved: () => run(session.refresh),
    save: () =>
      run(() =>
        session.save({ ...draft, versionId: draft.version?.value ?? '' }),
      ),
    query: () => run(session.query),
  }
}
