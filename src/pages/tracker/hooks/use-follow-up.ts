import { useTrackerRules } from '../utils/current'
import type { JobApplication } from '@/modules/tracker/contracts/jobs'
import { formatDate } from '@/utils/date'

export function useFollowUp(job: JobApplication) {
  const rules = useTrackerRules()

  if (!rules?.canFollowUp(job)) return null

  const badge = rules.getNextActionBadge(job)

  const date =
    badge && job.next_action_date
      ? displayDate(badge, job.next_action_date)
      : null

  return date || job.next_action ? { date, action: job.next_action } : null
}

function displayDate(badge: { label: string; tone: string }, date: string) {
  if (badge.tone === 'overdue')
    return { label: badge.label, tone: 'text-red-600 dark:text-red-400' }
  if (badge.tone === 'today')
    return { label: badge.label, tone: 'text-violet-700 dark:text-violet-300' }
  if (badge.label === '明天')
    return { label: badge.label, tone: 'text-muted-foreground' }

  return {
    label: formatDate(date, 'M/D'),
    tone: 'text-muted-foreground',
  }
}
