import { CircleHelp, Infinity as InfinityIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'
import { useAiQuota } from '@/hooks/use-ai-quota'
import { cn } from '@/lib/utils'
import useUpgradeDialogStore from '@/store/upgrade-dialog'
import {
  getPlanBadge,
  formatResetTime,
  getQuotaTone,
  getUsedPercent,
} from './utils'

/**
 * 用户中心的额度分区：展示 plan、今日已用/剩余、进度条、重置文案，
 * 并提供当前账户的额度说明。
 */
export function QuotaCard() {
  const { quota, loading, error, refetch } = useAiQuota()
  const openDialog = useUpgradeDialogStore((s) => s.openDialog)

  return (
    <Card className='gap-5 overflow-visible rounded-none border-0 border-b bg-transparent pt-0 pb-6 shadow-none ring-0'>
      <CardHeader className='flex flex-wrap items-start justify-between gap-3 px-0 pt-0'>
        <div className='min-w-0 space-y-1'>
          <CardTitle>AI 每日额度</CardTitle>
          <CardDescription>每次使用 AI 消耗的点数可能不同</CardDescription>
        </div>
        <CardAction>
          <Button
            size='sm'
            variant='outline'
            onClick={() => openDialog({ reason: 'manual' })}
          >
            <CircleHelp />
            额度说明
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className='px-0'>
        {loading ? (
          <QuotaCardSkeleton />
        ) : !quota ? (
          <div className='flex items-center gap-3 text-sm text-muted-foreground'>
            <p role='status'>额度信息加载失败</p>
            <Button size='sm' variant='outline' onClick={refetch}>
              重试
            </Button>
          </div>
        ) : (
          <>
            <QuotaCardBody quota={quota} />
            {error && (
              <p role='status' className='mt-2 text-sm text-muted-foreground'>
                刷新失败，当前显示上次查询的额度。
              </p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}

function PlanPill({ plan }: { plan: string }) {
  const badge = getPlanBadge(plan)

  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium',
        badge.className,
      )}
    >
      {badge.label}
    </span>
  )
}

function QuotaCardBody({
  quota,
}: {
  quota: NonNullable<ReturnType<typeof useAiQuota>['quota']>
}) {
  const { plan, remaining, dailyLimit, usedToday, unlimited, resetAt } = quota
  const tone = getQuotaTone(remaining)
  const percent = getUsedPercent(usedToday, dailyLimit)

  if (unlimited) {
    return (
      <div className='flex flex-col gap-4'>
        <div className='flex flex-wrap items-center justify-between gap-3'>
          <PlanPill plan={plan} />
          <span className='inline-flex items-center gap-1 text-sm font-medium text-amber-600 dark:text-amber-400'>
            <InfinityIcon className='size-4' />
            无限额度
          </span>
        </div>
        <p className='text-sm text-muted-foreground'>你的账户不限每日额度</p>
      </div>
    )
  }

  return (
    <div className='flex flex-col gap-4'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <PlanPill plan={plan} />
        <span
          className={cn(
            'text-sm font-medium tabular-nums',
            tone === 'low' && 'text-amber-600 dark:text-amber-500',
            tone === 'empty' && 'text-destructive',
          )}
        >
          今日剩余 {remaining}/{dailyLimit} 点
        </span>
      </div>
      <Progress value={percent} />
      <p className='text-sm text-muted-foreground'>
        今日已用 {usedToday} 点，{formatResetTime(resetAt)}
      </p>
    </div>
  )
}

function QuotaCardSkeleton() {
  return (
    <div className='flex flex-col gap-4'>
      <div className='flex items-center justify-between'>
        <Skeleton className='h-5 w-16 rounded-md' />
        <Skeleton className='h-5 w-24' />
      </div>
      <Skeleton className='h-2 w-full rounded-full' />
      <Skeleton className='h-4 w-40' />
    </div>
  )
}
