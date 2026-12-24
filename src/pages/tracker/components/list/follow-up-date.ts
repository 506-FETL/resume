import { useTrackerRules } from '../../utils/current'
import type { JobApplication } from '@/modules/tracker/contracts/jobs'
import { formatDate } from '@/utils/date'

export function useFollowUpDate(job: JobApplication) {
  const badge = useTrackerRules()?.getNextActionBadge(job)

  if (!badge || !job.next_action_date) return null
  if (badge.tone === 'overdue')
    return { label: badge.label, tone: 'text-red-700 dark:text-red-400' }
  if (badge.tone === 'today')
    return { label: badge.label, tone: 'text-amber-800 dark:text-amber-400' }
  if (badge.label === '明天')
    return { label: badge.label, tone: 'text-indigo-600 dark:text-indigo-300' }

  return {
    label: formatDate(job.next_action_date, 'M/D'),
    tone: 'text-muted-foreground',
  }
}
