import { ShareOverviewSkeleton } from '@/app/page-skeletons/share'
import { cn } from '@/lib/utils'
import useShareStore from '@/modules/share/flows/store'

export default function Overview() {
  const overview = useShareStore((state) => state.overview)
  const loading = useShareStore((state) => state.statsLoading)
  const error = useShareStore((state) => state.statsError)

  if (loading && !overview) return <ShareOverviewSkeleton />

  const stats = error ? null : overview
  const single = stats?.total === 1

  return (
    <div
      aria-label='分享概览'
      role='group'
      className={cn(
        'flex flex-wrap items-baseline gap-x-2 text-[13px] text-muted-foreground tabular-nums @max-[540px]/workspace:order-last @max-[540px]/workspace:w-full',
        single && 'sr-only',
      )}
    >
      <span>{stats?.total.toLocaleString() ?? '—'} 个链接</span>
      <span aria-hidden>·</span>
      <span>{stats?.active.toLocaleString() ?? '—'} 个有效</span>
      <span aria-hidden>·</span>
      <span>共 {stats?.views.toLocaleString() ?? '—'} 次访问</span>
    </div>
  )
}
