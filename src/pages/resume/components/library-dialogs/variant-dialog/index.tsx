import { useNavigate } from 'react-router-dom'
import { JdVariantDialog } from '@/modules/optimization/flows/components/jd-variant/components/generator-dialog'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import { useLibraryParent } from '@/modules/resume/library/store/library/parents'
import type { ResumeItem } from '@/modules/resume/library/store/items/item'
import useCurrentResumeStore from '@/modules/resume/store/current'
import type { JobContext } from '@/modules/tracker/store/job-context'
import { jobContextUrl } from '@/routes/tracker/job-context-url'
import { useDeriveJd } from '../../../hooks/use-derive-jd'

export interface VariantTask {
  jobId?: string
  jdText?: string
}

export default function VariantDialog({
  open,
  onClose,
  returnFocusTo,
  parentResumeId,
  resumes,
  jobContext,
  task,
}: {
  open: boolean
  onClose: () => void
  returnFocusTo: HTMLElement | null
  parentResumeId: string
  resumes: ResumeItem[]
  jobContext: JobContext | null
  task: VariantTask | null
}) {
  const navigate = useNavigate()

  const visible = resumes.find((item) => item.resume_id === parentResumeId)

  const { data: parent } = useLibraryParent(
    open && !visible ? parentResumeId : null,
  )

  const source = visible ?? parent ?? null
  const local = source?.isOffline || isOfflineResumeId(parentResumeId)
  const job = task ? null : jobContext
  const bindingJob = local ? null : job

  const descriptionId =
    !local &&
    !job &&
    !task &&
    (source?.linked_jd_excerpt ||
      source?.linked_jd_text ||
      source?.derived_status)
      ? parentResumeId
      : null

  const jd = useDeriveJd(open ? descriptionId : null)

  return (
    <JdVariantDialog
      returnFocusTo={returnFocusTo}
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      parentResumeId={parentResumeId}
      sourceResume={source}
      recentJds={[]}
      initialJd={task?.jdText ?? job?.jdText ?? jd.text}
      initialJdLoading={jd.loading}
      initialJdError={jd.error}
      onRetryInitialJd={jd.retry}
      jobId={bindingJob?.id}
      taskJobId={task?.jobId ?? job?.id}
      onOpenResume={(draftId) => {
        const target = resumes.find((r) => r.resume_id === draftId)

        useCurrentResumeStore
          .getState()
          .setCurrentResume(draftId, target?.type ?? 'default')

        navigate(
          bindingJob
            ? jobContextUrl('/resume/editor', bindingJob.id)
            : '/resume/editor',
        )
      }}
    />
  )
}
