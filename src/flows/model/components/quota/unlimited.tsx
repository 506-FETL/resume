import { Infinity as InfinityIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { quotaScaleClass } from './utils'

export function UnlimitedLabel({ menu = false }: { menu?: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 font-medium text-foreground',
        menu ? 'text-xs' : 'min-h-9 text-sm',
      )}
    >
      <InfinityIcon
        aria-hidden
        strokeWidth={2.25}
        className={cn(
          'text-amber-600 dark:text-amber-400',
          menu ? 'size-4' : 'size-5',
        )}
      />
      {menu ? '无限' : '无限额度'}
    </span>
  )
}

export function UnlimitedScale({
  reduced,
  className,
}: {
  reduced: boolean
  className?: string
}) {
  return (
    <div
      aria-hidden
      data-quota-unlimited
      className={cn(
        quotaScaleClass,
        'relative overflow-hidden bg-amber-200/80 dark:bg-amber-400/30',
        className,
      )}
    >
      {!reduced && (
        <>
          <span className='quota-energy' />
          <span className='quota-wave' />
        </>
      )}
    </div>
  )
}
