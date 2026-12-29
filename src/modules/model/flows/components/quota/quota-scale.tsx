import { UnlimitedScale } from './unlimited'
import type { AiQuota } from '@/modules/model/contracts/quota'
import { Progress } from '@/components/ui/progress'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { cn } from '@/lib/utils'
import { quotaScaleClass } from './utils'
import './scale.css'

export function QuotaScale({
  quota,
  className,
}: {
  quota: AiQuota
  className?: string
}) {
  const reduced = useReducedMotion()
  const { remaining, dailyLimit } = quota

  if (quota.unlimited)
    return <UnlimitedScale reduced={reduced} className={className} />

  const percent =
    dailyLimit > 0
      ? Math.max(0, Math.min(100, (remaining / dailyLimit) * 100))
      : 0

  return (
    <Progress
      aria-label='今日剩余额度'
      aria-valuetext={remaining + ' / ' + dailyLimit + ' 点'}
      value={percent}
      className={cn(
        quotaScaleClass,
        'bg-foreground/10',
        className,
        reduced ? '[&>div]:transition-none' : 'quota-fill',
      )}
    />
  )
}
