import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

interface MetricCardProps {
  label: string
  value: ReactNode
  icon?: LucideIcon
}

export default function MetricCard({
  label,
  value,
  icon: Icon,
}: MetricCardProps) {
  return (
    <div className='mt-3 flex min-w-0 items-center gap-2'>
      <div className='flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground'>
        {Icon && <Icon className='size-3.5 shrink-0' />}
        <span>{label}</span>
      </div>
      <div className='wrap-anywhere text-sm font-medium'>{value}</div>
    </div>
  )
}
