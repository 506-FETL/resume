import type { ComponentType, PropsWithChildren, ReactNode } from 'react'
import type { ToolTone } from '@/modules/optimization/ui/tools/types'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { TOOL_TONE_CLASS_MAP } from '../analysis-rules/const'

export type { ToolTone } from '@/modules/optimization/ui/tools/types'

export function ToolPanelCard({
  children,
  className,
}: PropsWithChildren<{ className?: string }>) {
  return (
    <section
      className={cn(
        'min-w-0 space-y-4 border-t border-border/60 pt-5',
        className,
      )}
    >
      {children}
    </section>
  )
}

export function ToolPanelHeader({
  action,
  badge,
  description,
  icon: Icon,
  title,
}: {
  action?: ReactNode
  badge?: ReactNode
  description?: string
  icon?: ComponentType<{ className?: string }>
  title: string
}) {
  return (
    <header>
      <div className='flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between'>
        <div className='flex min-w-0 flex-1 gap-3'>
          {Icon && (
            <div className='mt-1 shrink-0 text-muted-foreground'>
              <Icon className='size-4' />
            </div>
          )}
          <div className='min-w-0 flex-1 space-y-1.5'>
            <div className='flex flex-wrap items-center gap-2'>
              <h2 className='wrap-break-word text-base font-semibold leading-6'>
                {title}
              </h2>
              {badge}
            </div>
            {description && (
              <p className='text-sm leading-6 text-muted-foreground'>
                {description}
              </p>
            )}
          </div>
        </div>
        {action && (
          <div className='w-full shrink-0 lg:w-auto lg:self-start'>
            {action}
          </div>
        )}
      </div>
    </header>
  )
}

export function ToolPanelBody({
  children,
  className,
}: PropsWithChildren<{ className?: string }>) {
  return <div className={cn('min-w-0 space-y-3', className)}>{children}</div>
}

export function ToolMetaBadge({
  children,
  tone = 'default',
}: PropsWithChildren<{ tone?: ToolTone }>) {
  const toneClass = TOOL_TONE_CLASS_MAP[tone]

  return (
    <Badge
      variant='outline'
      className={cn('rounded-full border', toneClass.badge)}
    >
      {children}
    </Badge>
  )
}
