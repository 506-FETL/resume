import { useDelayedBusy } from '@/hooks/timing/use-delayed-busy'
import { AnimatedContent } from '@/components/motion/animated-content'
import { Spinner } from '@/components/ui/spinner'
import type { RefObject } from 'react'
import { useLayoutEffect, useRef } from 'react'
import { Check, CircleAlert, Cloud, RotateCcw } from 'lucide-react'
import { AnimatePresence, motion, useIsPresent } from 'motion/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { Button } from '@/components/ui/button'
import { CONTENT_SWITCH } from '@/lib/motion'
import { cn } from '@/lib/utils'

interface WorkflowSaveFeedbackProps {
  status: 'idle' | 'pending' | 'saving' | 'saved' | 'conflict' | 'error'
  error?: string | null
  onRetry: () => void
}

const STATUS_LABEL = {
  idle: '自动保存',
  pending: '等待保存',
  saving: '保存中…',
  saved: '已保存',
  conflict: '进度已变化，请复制草稿后刷新',
  error: '保存失败，草稿已保留',
}

function FeedbackState({
  status,
  onRetry,
  returnFocusRef,
}: Pick<WorkflowSaveFeedbackProps, 'status' | 'onRetry'> & {
  returnFocusRef: RefObject<HTMLDivElement | null>
}) {
  const reduce = useReducedMotion()
  const isPresent = useIsPresent()
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const node = ref.current

    if (!node) return

    if (!isPresent && node.contains(document.activeElement)) {
      returnFocusRef.current?.focus({ preventScroll: true })
    }

    node.inert = !isPresent

    if (isPresent) node.removeAttribute('aria-hidden')
    else node.setAttribute('aria-hidden', 'true')
  }, [isPresent, returnFocusRef])

  return (
    <motion.div
      ref={ref}
      className={cn(
        'inline-flex min-h-7 items-center gap-1.5',
        status === 'error' ? 'text-destructive' : 'text-muted-foreground',
      )}
      initial={reduce ? false : { opacity: 0, transform: 'translateY(4px)' }}
      animate={{ opacity: 1, transform: 'translateY(0px)' }}
      exit={{
        opacity: 0,
        transform: 'translateY(0px)',
        transition: {
          ...CONTENT_SWITCH.exit,
          ...(reduce && { duration: 0 }),
        },
      }}
      transition={{
        ...CONTENT_SWITCH.enter,
        ...(reduce && { duration: 0 }),
      }}
    >
      {status === 'error' && (
        <Button
          variant='ghost'
          size='sm'
          className='h-7 gap-1 px-2 text-xs'
          onClick={() => {
            if (!isPresent) return

            returnFocusRef.current?.focus({ preventScroll: true })
            onRetry()
          }}
        >
          <RotateCcw className='size-3' />
          重试
        </Button>
      )}
    </motion.div>
  )
}

export default function WorkflowSaveFeedback({
  status,
  error,
  onRetry,
}: WorkflowSaveFeedbackProps) {
  const ref = useRef<HTMLDivElement>(null)
  const showSaving = useDelayedBusy(status === 'saving')
  const failed = status === 'conflict' || status === 'error'

  const Icon =
    status === 'saving' && showSaving
      ? Spinner
      : status === 'saved'
        ? Check
        : failed
          ? CircleAlert
          : Cloud

  return (
    <div
      ref={ref}
      tabIndex={-1}
      aria-label={STATUS_LABEL[status]}
      aria-description={failed ? (error ?? undefined) : undefined}
      className='flex min-h-7 items-center gap-1.5 text-xs outline-none'
    >
      <span role='status' className='sr-only'>
        {STATUS_LABEL[status]}
      </span>
      <AnimatedContent
        animationKey={`${status}-${showSaving}`}
        className='flex size-3.5 shrink-0 items-center justify-center'
      >
        <Icon
          aria-hidden
          className={cn(
            'size-3.5',
            status === 'saving' && !showSaving && 'invisible',
          )}
        />
      </AnimatedContent>
      <span
        aria-hidden
        className={failed ? 'text-destructive' : 'text-muted-foreground'}
      >
        {STATUS_LABEL[status]}
      </span>
      <AnimatePresence initial={false}>
        {status === 'error' && (
          <FeedbackState
            key='retry'
            status={status}
            onRetry={onRetry}
            returnFocusRef={ref}
          />
        )}
      </AnimatePresence>
    </div>
  )
}
