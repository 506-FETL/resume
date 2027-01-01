import { useNavigate } from 'react-router-dom'
import { JdVariantDialog } from '@/modules/optimization/flows/components/jd-variant/components/generator-dialog'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import { useLibraryParent } from '@/modules/resume/library/store/library/parents'
import type { DeriveTarget } from '@/modules/resume/library/store/selection/resume-ui'
import type { ResumeItem } from '@/modules/resume/library/store/items/item'
import useCurrentResumeStore from '@/modules/resume/store/current'
import type { JobContext } from '@/modules/tracker/store/job-context'
import { jobContextUrl } from '@/routes/tracker/job-context-url'
import { useDeriveJd } from '../../../hooks/use-derive-jd'

export default function VariantDialog({
  open,
  onClose,
  returnFocusTo,
  target: { parentResumeId, task },
  resumes,
  jobContext,
}: {
  open: boolean
  onClose: () => void
  returnFocusTo: HTMLElement | null
  target: DeriveTarget
  resumes: ResumeItem[]
  jobContext: JobContext | null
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
        useCurrentResumeStore.getState().setCurrentResume(draftId)

        navigate(
          bindingJob
            ? jobContextUrl('/resume/editor', bindingJob.id)
            : '/resume/editor',
        )
      }}
    />
  )
}
