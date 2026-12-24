import { motion } from 'motion/react'
import type { TrackerMetricKey } from '@/modules/tracker/contracts/jobs'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { memo } from 'react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { DURATION, EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { useCountUp } from '../../hooks/use-count-up'

interface MetricCardProps {
  metricKey: TrackerMetricKey | null
  label: string
  description: string
  value: number
  board: boolean
  active: boolean
  accent?: boolean
  loading: boolean
  error: boolean
  onClick: (key: TrackerMetricKey | null) => void
}

function MetricCardComponent({
  metricKey,
  label,
  description,
  value,
  board,
  active,
  accent,
  loading,
  error,
  onClick,
}: MetricCardProps) {
  const reduce = useReducedMotion()
  const display = useCountUp(value)

  const actionLabel = board
    ? metricKey === null
      ? '取消看板定位'
      : metricKey === 'pending'
        ? '定位待跟进职位'
        : '定位到' + label + '列'
    : metricKey === null
      ? '显示全部阶段'
      : active
        ? '再次点击取消筛选'
        : '筛选相关职位'

  const accessibleLabel = `${label}：${loading ? '加载中' : error ? '不可用' : `${value} 个职位`}，${actionLabel}`

  return (
    <Button
      type='button'
      variant='ghost'
      size='sm'
      onClick={() => onClick(metricKey)}
      disabled={loading || error}
      aria-pressed={active}
      aria-label={accessibleLabel}
      aria-description={description}
      style={{
        transitionDuration: `${reduce ? 0 : DURATION.fast}s`,
        transitionTimingFunction: `cubic-bezier(${EASE.out.join(',')})`,
      }}
      className={cn(
        'relative h-9 min-w-0 gap-1.5 rounded-none border-0 px-0 text-[13px] text-muted-foreground hover:bg-transparent dark:hover:bg-transparent',
        active && 'font-semibold text-foreground',
      )}
    >
      {active && (
        <motion.span
          aria-hidden
          layoutId={reduce ? undefined : 'tracker-filter-mark'}
          className='absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-foreground'
          transition={{ duration: reduce ? 0 : DURATION.base, ease: EASE.out }}
        />
      )}
      <span>{label}</span>
      {loading ? (
        <Skeleton
          className={cn('h-4 w-5 shrink-0', reduce && 'animate-none')}
        />
      ) : (
        <span
          className={cn(
            'text-xs font-medium tabular-nums text-muted-foreground',
            active && 'text-foreground',
            error && 'text-muted-foreground',
            accent && value > 0 && 'text-amber-700 dark:text-amber-400',
          )}
        >
          {error ? '—' : display}
        </span>
      )}
    </Button>
  )
}

export const MetricCard = memo(MetricCardComponent)
