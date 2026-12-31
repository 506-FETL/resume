import {
  type KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
} from 'react'
import { createPortal } from 'react-dom'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { useDelayedBusy } from '@/hooks/timing/use-delayed-busy'
import { cn } from '@/lib/utils'

export function OpeningFeedback({
  title,
  opener,
  onClose,
  failed,
}: {
  title: string
  opener: HTMLElement | null
  onClose: () => void
  failed?: boolean
}) {
  const showPending = useDelayedBusy(!failed)

  const parentDialog = opener?.closest<HTMLElement>(
    '[role="dialog"], [role="alertdialog"]',
  )

  const label = failed ? `暂时无法打开「${title}」` : `正在打开「${title}」`

  const close = useCallback(() => {
    opener?.focus({ preventScroll: true })
    onClose()
  }, [opener, onClose])

  const onEscape = useCallback(
    (event: KeyboardEvent | ReactKeyboardEvent) => {
      if (event.key !== 'Escape') return

      event.preventDefault()
      event.stopPropagation()
      close()
    },
    [close],
  )

  useEffect(() => {
    opener?.addEventListener('keydown', onEscape)

    return () => opener?.removeEventListener('keydown', onEscape)
  }, [opener, onEscape])

  if (!showPending && !failed)
    return (
      <span className='sr-only' role='status'>
        {label}
      </span>
    )

  return createPortal(
    <Alert
      onKeyDown={onEscape}
      role={failed ? 'alert' : 'status'}
      className={cn(
        'inset-x-3 bottom-3 z-50 mx-auto flex w-fit max-w-[calc(100%-1.5rem)] items-center gap-2 px-3 py-2 shadow-sm',
        parentDialog ? 'absolute' : 'fixed',
      )}
    >
      <span>{label}</span>
      {failed && (
        <Button
          type='button'
          variant='outline'
          size='sm'
          onClick={() => window.location.reload()}
        >
          刷新页面
        </Button>
      )}
      <Button type='button' size='sm' variant='ghost' onClick={close}>
        取消
      </Button>
    </Alert>,
    parentDialog?.isConnected ? parentDialog : document.body,
  )
}
