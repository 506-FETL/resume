import type { JobApplication } from '@/modules/tracker/contracts/jobs'
import { Star } from 'lucide-react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { DURATION, EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'
import {
  getTrackerAccountScope,
  isTrackerAccountScopeCurrent,
} from '@/store/tracker/account-scope'
import useTrackerStore from '../../store'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'

export function FocusButton({
  job,
  className,
}: {
  className?: string
  job: Pick<JobApplication, 'id' | 'position' | 'focused_at'>
}) {
  const reduce = useReducedMotion()
  const focused = Boolean(job.focused_at)

  return (
    <Button
      type='button'
      variant='ghost'
      size='icon-sm'
      className={cn(
        'shrink-0 cursor-pointer [@media(pointer:coarse)]:size-11',
        focused
          ? 'text-amber-500 hover:text-amber-600 dark:text-amber-400 dark:hover:text-amber-300'
          : 'text-muted-foreground',
        className,
      )}
      aria-label={`${focused ? '取消关注' : '关注'}${job.position}`}
      aria-pressed={focused}
      style={{
        transitionDuration: `${reduce ? 0 : DURATION.fast}s`,
        transitionTimingFunction: `cubic-bezier(${EASE.out.join(',')})`,
      }}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation()

        const scope = getTrackerAccountScope()
        const state = useTrackerStore.getState()

        if (focused && state.focusedOnly && !state.drawerOpen)
          (
            document.getElementById('tracker-focus-filter') ??
            document.getElementById('tracker-filter-focused')
          )?.focus({ preventScroll: true })

        useTrackerStore
          .getState()
          .toggleJobFocus(job.id, !focused, job.focused_at)
          .catch((error) => {
            if (isTrackerAccountScopeCurrent(scope))
              toast.error('关注标记保存失败', {
                description: getTrackerErrorMessage(error),
              })
          })
      }}
    >
      <Star
        aria-hidden
        className={cn(
          'size-4',
          focused && 'fill-amber-300 dark:fill-amber-400',
        )}
      />
    </Button>
  )
}
