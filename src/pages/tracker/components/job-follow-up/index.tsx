import type { JobApplication } from '@/modules/tracker/contracts/jobs'
import { CalendarDays } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useTrackerRules } from '../../utils/current'

export function JobFollowUp({
  job,
  board = false,
  table = false,
}: {
  job: JobApplication
  board?: boolean
  table?: boolean
}) {
  const badge = useTrackerRules()?.getNextActionBadge(job)

  if (!job.next_action && !badge) return null

  const badgeNode = badge && (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 font-medium tabular-nums',
        badge.tone === 'today' && 'text-amber-800 dark:text-amber-400',
        badge.tone === 'overdue' && 'text-red-700 dark:text-red-400',
      )}
    >
      <CalendarDays className='size-3.5' />
      {badge.label}
    </span>
  )

  const actionNode = job.next_action && (
    <span
      className={cn(
        'min-w-0 max-w-full',
        board
          ? 'truncate text-xs text-foreground/75'
          : table
            ? 'line-clamp-2 wrap-anywhere text-[13px] text-foreground/80'
            : 'flex-[1_1_9rem] wrap-anywhere text-[13px] text-foreground/80',
      )}
    >
      {job.next_action}
    </span>
  )

  return (
    <div
      className={cn(
        'flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 text-xs leading-5 text-muted-foreground',
        table
          ? 'flex-col-reverse'
          : board
            ? 'mt-1 flex-nowrap items-center justify-end'
            : 'mt-2 ml-12 mr-1',
      )}
    >
      {board ? (
        <>
          {actionNode}
          {badgeNode}
        </>
      ) : (
        <>
          {badgeNode}
          {actionNode}
        </>
      )}
    </div>
  )
}
