import { PaperSkeleton } from '@/components/loading-skeleton'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { Button } from '@/components/ui/button'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export default function TemplateResourceStatus({
  error,
  onRetry,
  children,
}: {
  children?: ReactNode
  error?: string
  onRetry?: () => void
}) {
  const reduced = useReducedMotion()

  if (!error) return <PaperSkeleton label='正在准备简历预览' />

  return (
    <div
      className={cn(
        'flex min-h-40 flex-col items-center justify-center gap-3 p-6 text-sm text-muted-foreground',
        !reduced &&
          'animate-in fade-in-0 slide-in-from-bottom-2 duration-(--ui-motion-base) ease-(--ui-motion-enter-ease)',
      )}
      role='alert'
    >
      <p>{error}</p>
      {onRetry && (
        <Button variant='outline' size='sm' onClick={onRetry}>
          重试
        </Button>
      )}
      {children}
    </div>
  )
}
