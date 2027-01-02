import { Infinity as InfinityIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { QuotaMeterSkeleton } from '@/modules/model/flows/components/quota/skeleton'
import { useAiQuota } from '@/modules/model/flows/components/quota/use-ai-quota'
import { ConnectionLabel } from './connection-label'
import { cn } from '@/lib/utils'
import { formatResetTime, getQuotaTone, getUsedPercent } from './utils'

export function QuotaMeter({ className }: { className?: string }) {
  const { connection, quota, loading, error, refetch, refreshing } =
    useAiQuota()

  if (connection)
    return <ConnectionLabel connection={connection} className={className} />

  if (loading) {
    return <QuotaMeterSkeleton className={className} />
  }

  const retry = error ? (
    <Button variant='link' size='xs' disabled={refreshing} onClick={refetch}>
      {quota ? '额度刷新失败，点击重试' : '额度加载失败，点击重试'}
    </Button>
  ) : null

  if (!quota) return retry

  const { remaining, dailyLimit, usedToday, unlimited } = quota
  const tone = getQuotaTone(remaining)
  const percent = getUsedPercent(usedToday, dailyLimit)

  if (unlimited) {
    return (
      <div
        className={cn(
          'flex items-center justify-center gap-1 py-1 text-xs text-amber-600 dark:text-amber-400',
          className,
        )}
      >
        <InfinityIcon className='size-3' />
        AI 额度无限
        {retry}
      </div>
    )
  }

  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-center gap-2 py-1 text-xs',
        className,
      )}
    >
      <span
        className={cn(
          'text-muted-foreground',
          tone === 'low' && 'text-amber-600 dark:text-amber-500',
          tone === 'empty' && 'text-destructive',
        )}
      >
        {tone === 'empty'
          ? `今日额度已用完，${formatResetTime(quota.resetAt)}`
          : `今日剩余 ${remaining}/${dailyLimit}`}
      </span>
      {tone !== 'empty' && <Progress value={percent} className='h-1 w-16' />}
      {retry}
    </div>
  )
}
