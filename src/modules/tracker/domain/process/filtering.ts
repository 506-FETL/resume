import type {
  ApplicationStatus,
  JobApplication,
  TrackerMetricKey,
  TrackerSortBy,
  TrackerSortDir,
} from '../../contracts/jobs'
import { ACTIVE_COMPANY_STATUSES, APPLICATION_STATUS_ORDER } from './status'
import type { FollowUpTime } from './business-date'
import { getDaysInStage } from './follow-up'

// 看板统计只有聚合后的阶段数；列表先对单个岗位算出待办，两处共用阶段的业务含义。
export function matchesStage(
  status: ApplicationStatus,
  metric: Exclude<TrackerMetricKey, 'pending'>,
) {
  return metric === 'applied'
    ? ACTIVE_COMPANY_STATUSES.includes(status)
    : metric === status
}

// 列表排序比较器（返回新数组，不改原数组）
export function sortJobs(
  now: FollowUpTime,
  jobs: JobApplication[],
  sortBy: TrackerSortBy,
  sortDir: TrackerSortDir,
): JobApplication[] {
  const dir = sortDir === 'asc' ? 1 : -1

  if (sortBy === 'company') {
    const collator = new Intl.Collator('zh-Hans-CN')

    return [...jobs].sort(
      (a, b) => collator.compare(a.company, b.company) * dir,
    )
  }

  const ranks = jobs.map((job) => {
    if (sortBy === 'days') return { job, rank: getDaysInStage(now, job) }
    if (sortBy === 'status') {
      const index = APPLICATION_STATUS_ORDER.indexOf(job.status)

      return { job, rank: index < 0 ? APPLICATION_STATUS_ORDER.length : index }
    }

    const time = Date.parse(
      sortBy === 'updated' ? job.updated_at : job.created_at,
    )

    return { job, rank: Number.isNaN(time) ? 0 : time }
  })

  return ranks.sort((a, b) => (a.rank - b.rank) * dir).map(({ job }) => job)
}
