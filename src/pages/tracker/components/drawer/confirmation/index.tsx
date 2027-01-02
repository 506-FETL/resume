import type { JobApplication } from '@/modules/tracker/contracts/jobs'
import type { useJobDrawer } from '../use-job-drawer'
import { JobConfirmation } from '../../job-confirmation'

type Props = {
  selectedJob: Pick<JobApplication, 'company' | 'position'>
} & Pick<
  ReturnType<typeof useJobDrawer>,
  | 'confirmKind'
  | 'confirmOpen'
  | 'setConfirmOpen'
  | 'confirmTriggerRef'
  | 'closeButtonRef'
  | 'handleProgressChange'
  | 'handleReject'
  | 'handleDelete'
>

export function DrawerConfirmation({
  selectedJob,
  confirmKind,
  confirmOpen,
  setConfirmOpen,
  confirmTriggerRef,
  closeButtonRef,
  handleProgressChange,
  handleReject,
  handleDelete,
}: Props) {
  return (
    <JobConfirmation
      job={selectedJob}
      action={
        confirmKind === 'delete'
          ? 'delete'
          : confirmKind === 'jump-offer'
            ? 'offer'
            : 'rejected'
      }
      open={confirmOpen}
      onOpenChange={setConfirmOpen}
      onConfirm={() => {
        if (confirmKind === 'delete') handleDelete()
        else if (confirmKind === 'reject') handleReject()
        else handleProgressChange('offer')
      }}
      onOpenAutoFocus={() => {
        confirmTriggerRef.current =
          document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null
      }}
      onCloseAutoFocus={(event) => {
        event.preventDefault()

        const trigger = confirmTriggerRef.current
        const target = trigger?.isConnected ? trigger : closeButtonRef.current

        target?.focus({ preventScroll: true })
      }}
    />
  )
}
