import type { DeleteTarget } from '../context'
import { useState } from 'react'
import { toast } from 'sonner'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import {
  captureJobDeletion,
  isTrackerAccountScopeError,
} from '@/store/tracker/account-scope'
import { useDelayedBusy } from '@/hooks/timing/use-delayed-busy'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION } from '@/lib/motion'
import useTrackerStore from '../../../../store'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'
import { focusColumn } from '../focus'

export function DeleteCardDialog({
  target: { job, trigger },
  onClosed,
}: {
  target: DeleteTarget
  onClosed: () => void
}) {
  const [target] = useState(() => captureJobDeletion(job))
  const [open, setOpen] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const showBusy = useDelayedBusy(busy)
  const reduce = useReducedMotion()

  async function remove() {
    setBusy(true)
    setError(null)

    try {
      await useTrackerStore.getState().deleteJob(target)
      setOpen(false)
      toast.success('已删除职位')
    } catch (error) {
      if (!isTrackerAccountScopeError(error))
        setError(getTrackerErrorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
      <AlertDialogContent
        size='sm'
        style={{ animationDuration: reduce ? '0s' : DURATION.fast + 's' }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()

          if (trigger.isConnected) trigger.focus({ preventScroll: true })
          else focusColumn(job.status)

          onClosed()
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>确认删除职位？</AlertDialogTitle>
          <AlertDialogDescription className='wrap-anywhere'>
            「{job.company} · {job.position}
            」及其投递记录、原件和历次更正文件将永久删除，无法恢复。
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error && (
          <p role='alert' className='text-sm text-destructive'>
            {error}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>取消</AlertDialogCancel>
          <Button
            type='button'
            variant='destructive'
            aria-busy={busy}
            disabled={busy}
            onClick={remove}
          >
            {showBusy && <Spinner aria-hidden />}
            删除
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
