import type { RefCallback } from 'react'
import type { JobApplication } from '@/modules/tracker/contracts/jobs'
import { JobConfirmation } from '../../job-confirmation'
import { TRACKER_SEARCH_INPUT_ID } from '../../../const'

export interface PendingMove {
  job: Pick<JobApplication, 'id' | 'company' | 'position'>
  newStatus: 'offer' | 'rejected'
}

interface MoveConfirmationProps {
  pendingMove: PendingMove
  open: boolean
  onOpenChange: (open: boolean) => void
  scrollContainerRef: React.RefObject<HTMLDivElement | null>
  focusCancel: RefCallback<HTMLButtonElement>
  commitMove: (jobId: string, status: PendingMove['newStatus']) => void
}

export function MoveConfirmation({
  pendingMove: { job, newStatus },
  open,
  onOpenChange,
  scrollContainerRef,
  focusCancel,
  commitMove,
}: MoveConfirmationProps) {
  return (
    <JobConfirmation
      job={job}
      action={newStatus}
      open={open}
      onOpenChange={onOpenChange}
      onConfirm={() => commitMove(job.id, newStatus)}
      cancelRef={focusCancel}
      onCloseAutoFocus={(event) => {
        event.preventDefault()

        const card = scrollContainerRef.current?.querySelector<HTMLElement>(
          `[data-motion-drag-item="${CSS.escape(job.id)}"]`,
        )

        const fallback = document.getElementById(TRACKER_SEARCH_INPUT_ID)
        const target = card ?? fallback

        target?.focus({ preventScroll: true })
      }}
    />
  )
}
