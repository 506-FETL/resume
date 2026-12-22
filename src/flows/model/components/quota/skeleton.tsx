import { LoadingRegion } from '@/components/loading-skeleton'
import { Skeleton } from '@/components/ui/skeleton'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { cn } from '@/lib/utils'
import { quotaScaleClass } from './utils'
import './scale.css'

function ScaleSkeleton({ className }: { className?: string }) {
  const reduced = useReducedMotion()

  return (
    <Skeleton
      className={cn(
        quotaScaleClass,
        'relative overflow-hidden bg-foreground/10 animate-none',
        !reduced && 'quota-loading',
        className,
      )}
    />
  )
}

export function QuotaMenuSkeleton() {
  return (
    <LoadingRegion
      label='正在读取 AI 额度'
      className='flex flex-col gap-2 px-2 py-2'
    >
      <div className='flex items-center justify-between text-xs text-muted-foreground'>
        今日 AI 额度
        <Skeleton className='h-3 w-12' />
      </div>
      <ScaleSkeleton className='my-0' />
    </LoadingRegion>
  )
}

export function QuotaMeterSkeleton({ className }: { className?: string }) {
  return (
    <LoadingRegion
      label='正在读取 AI 额度'
      className={cn(
        'flex min-h-6 items-center justify-center gap-2 py-1',
        className,
      )}
    >
      <Skeleton className='h-3 w-18' />
      <Skeleton className='h-1 w-16' />
    </LoadingRegion>
  )
}

export function QuotaCardSkeleton() {
  return (
    <LoadingRegion label='正在读取 AI 额度'>
      <div className='flex h-9 items-center justify-between'>
        <Skeleton className='h-4 w-14' />
        <Skeleton className='h-6 w-24' />
      </div>
      <ScaleSkeleton />
      <div className='flex items-center justify-between'>
        <Skeleton className='h-4 w-20' />
        <Skeleton className='h-4 w-24' />
      </div>
    </LoadingRegion>
  )
}
