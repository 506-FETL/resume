import type { AiQuota } from '@/lib/supabase/quota'
import { CircleHelp, Infinity as InfinityIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { useAiQuota } from '@/hooks/use-ai-quota'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { cn } from '@/lib/utils'
import useUpgradeDialogStore from '@/store/upgrade-dialog'
import { QuotaCardSkeleton } from './skeleton'
import {
  formatResetTime,
  getPlanBadge,
  getQuotaTone,
  quotaScaleClass,
} from './utils'

export function QuotaCard() {
  const { quota, loading, error, refetch, refreshing } = useAiQuota()
  const openDialog = useUpgradeDialogStore((state) => state.openDialog)

  return (
    <section className='min-w-0' aria-label='AI 每日额度'>
      <div className='mb-3 flex items-center'>
        <h2 className='text-base leading-6 font-semibold sm:text-[17px]'>
          AI 每日额度
        </h2>
        <Button
          variant='ghost'
          size='icon-sm'
          className='-my-1 text-muted-foreground'
          aria-label='额度说明'
          title='额度说明'
          onClick={(event) => {
            event.currentTarget.focus({ preventScroll: true })
            openDialog({ reason: 'manual' })
          }}
        >
          <CircleHelp />
        </Button>
      </div>
      {loading ? (
        <QuotaCardSkeleton />
      ) : (
        <>
          {quota && <QuotaBody quota={quota} />}
          {(!quota || error) && (
            <div className='mt-2 flex items-center gap-2 text-[13px] text-muted-foreground'>
              <p role='status'>
                {quota ? '刷新失败，当前显示上次查询的额度。' : '额度加载失败'}
              </p>
              <Button
                size='sm'
                variant='outline'
                disabled={refreshing}
                onClick={refetch}
              >
                重试
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  )
}

function QuotaBody({ quota }: { quota: AiQuota }) {
  const reduced = useReducedMotion()
  const { plan, remaining, dailyLimit, usedToday, unlimited, resetAt } = quota
  const tone = getQuotaTone(remaining)

  const percent =
    dailyLimit > 0
      ? Math.max(0, Math.min(100, (remaining / dailyLimit) * 100))
      : 0

  return (
    <div className='text-[13px] text-muted-foreground tabular-nums'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <span>{getPlanBadge(plan).label}</span>
        {unlimited ? (
          <span className='inline-flex items-center gap-1 text-sm font-medium text-foreground'>
            <InfinityIcon className='size-4' />
            无限额度
          </span>
        ) : (
          <span className='inline-flex items-baseline gap-1.5'>
            剩余
            <strong
              className={cn(
                'text-2xl leading-9 font-semibold tracking-tight text-foreground',
                tone === 'low' && 'text-amber-700 dark:text-amber-400',
                tone === 'empty' && 'text-destructive',
              )}
            >
              {remaining}
            </strong>
            / {dailyLimit} 点
          </span>
        )}
      </div>
      {!unlimited && (
        <>
          <Progress
            aria-label='今日剩余额度'
            aria-valuetext={remaining + ' / ' + dailyLimit + ' 点'}
            value={percent}
            className={cn(
              quotaScaleClass,
              'bg-foreground/10',
              reduced && '[&>div]:transition-none',
            )}
          />
          <div className='flex flex-wrap justify-between gap-x-3 gap-y-1 text-xs'>
            <span>今日已用 {usedToday} 点</span>
            <span>{formatResetTime(resetAt)}</span>
          </div>
        </>
      )}
    </div>
  )
}
