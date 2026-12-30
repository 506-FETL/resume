import { trackerBusinessDate } from '@/modules/tracker/contracts/follow-up'
import type { SubmissionFormProps } from './types'
import type { SubmissionMaterialKind } from '@/modules/tracker/contracts/submissions'
import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION } from '@/lib/motion'
import {
  saveSubmission,
  type SubmissionDraft,
} from '@/modules/tracker/flows/submission'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'
import { toast } from 'sonner'
import type { TrackerOption } from '../../../lib/use-tracker-options'
import { useTrackerResumeName } from '../../../lib/resume-resources'
import useTrackerStore from '../../../store'

type FormDraft = Omit<SubmissionDraft, 'versionId'> & {
  pickedName: string
  version?: TrackerOption
}

export function useSubmissionForm({ onClose, ...target }: SubmissionFormProps) {
  const { jobId, correctingRecord } = target
  const correcting = Boolean(correctingRecord)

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

  const [draft, setDraft] = useState<FormDraft>(() => ({
    kind: correcting ? 'platform' : 'pending',
    resumeId: job?.resume_id ?? '',
    pickedName: '',
    date: trackerBusinessDate(new Date()),
    channel: '',
    note: '',
    reason: '',
  }))

  const update = (fields: Partial<FormDraft>) =>
    setDraft((current) => ({ ...current, ...fields }))

  const name = useTrackerResumeName(
    draft.resumeId,
    draft.kind === 'platform' && !draft.pickedName,
  )

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    if (!job || busy) return

    setBusy(true)
    setError(null)

    try {
      await saveSubmission(target, {
        ...draft,
        versionId: draft.version?.value ?? '',
      })
    } catch (cause) {
      setError(getTrackerErrorMessage(cause, '保存失败，请重试'))
      setBusy(false)

      return
    }

    close()

    useTrackerStore
      .getState()
      .refreshSubmissionJob(jobId)
      .catch(() => {
        toast.warning('投递已保存，职位进度读取失败，请刷新查看。')
      })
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
    save,
  }
}
