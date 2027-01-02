import { UnlimitedLabel } from './unlimited'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { QuotaScale } from './quota-scale'
import { QuotaMenuSkeleton } from '@/modules/model/flows/components/quota/skeleton'
import { useAiQuota } from '@/modules/model/flows/components/quota/use-ai-quota'
import { ConnectionLabel } from './connection-label'
import { cn } from '@/lib/utils'
import { getPlanBadge, getQuotaTone } from './utils'

export function QuotaMenuRow() {
  const { connection, quota, loading, refetch, refreshing, error } =
    useAiQuota()

  if (connection) return <ConnectionLabel connection={connection} />

  if (loading) {
    return <QuotaMenuSkeleton />
  }

  const retry = (
    <DropdownMenuItem
      disabled={refreshing}
      className='text-xs'
      onSelect={(event) => {
        event.preventDefault()
        refetch()
      }}
    >
      {quota ? '额度刷新失败，点击重试' : '额度加载失败，点击重试'}
    </DropdownMenuItem>
  )

  if (!quota) return retry

  const { remaining, dailyLimit, plan, unlimited } = quota
  const badge = getPlanBadge(plan)
  const tone = getQuotaTone(remaining)

  return (
    <div className='flex flex-col gap-2 px-2 py-2'>
      <div className='flex flex-wrap items-center justify-between gap-1 text-xs'>
        <span className='inline-flex items-center gap-1.5 text-muted-foreground'>
          今日 AI 额度
          <span
            className={cn(
              'inline-flex items-center rounded px-1.5 py-0 text-xs font-medium leading-4',
              badge.className,
            )}
          >
            {badge.label}
          </span>
        </span>
        {unlimited ? (
          <UnlimitedLabel menu />
        ) : (
          <span
            className={cn(
              'font-medium tabular-nums',
              tone === 'low' && 'text-amber-600 dark:text-amber-500',
              tone === 'empty' && 'text-destructive',
            )}
          >
            剩余 {remaining}/{dailyLimit}
          </span>
        )}
      </div>
      <QuotaScale quota={quota} className='my-0' />
      {error && retry}
    </div>
  )
}
