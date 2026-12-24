import type { ReactElement } from 'react'
import { useRef } from 'react'
import { ArrowRight, Check, ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type {
  JobApplication,
  ApplicationStatus,
} from '@/modules/tracker/contracts/jobs'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION } from '@/lib/motion'
import { cn } from '@/lib/utils'
import {
  ACTIVE_APPLICATION_STAGES,
  APPLICATION_STATUS_CONFIG,
  TERMINAL_APPLICATION_STATUSES,
} from '../../../const'
import { getTrackerNextAction } from '../../../utils'

import { STAGE_ICON } from './const'

interface Props {
  job: JobApplication
  onChange: (status: ApplicationStatus) => void
  resultTrigger?: ReactElement
  board?: boolean
  className?: string
}

export function StageMenu({
  job,
  onChange,
  resultTrigger,
  board,
  className,
}: Props) {
  const { status } = job
  const next = getTrackerNextAction(job).targetStatus
  const reduce = useReducedMotion()
  const pendingRef = useRef<ApplicationStatus | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  const option = (stage: ApplicationStatus) => {
    const Icon = stage === next ? ArrowRight : STAGE_ICON[stage]
    const current = stage === status

    const warning =
      board &&
      !job.has_submission &&
      stage === 'applied' &&
      !current &&
      status !== 'rejected'

    return (
      <DropdownMenuItem
        key={stage}
        className={cn(
          'min-h-9 gap-3 rounded-md px-2.5',
          stage === 'offer' && 'text-emerald-700 dark:text-emerald-400',
          current && 'font-semibold text-indigo-600 dark:text-indigo-400',
          stage === next &&
            'bg-indigo-500/10 font-semibold text-indigo-600 dark:text-indigo-400',
        )}
        onSelect={() => {
          if (!current) pendingRef.current = stage
        }}
      >
        <Icon aria-hidden />
        <span>
          {stage === next && '推进到'}
          {APPLICATION_STATUS_CONFIG[stage].label}
          {warning && (
            <span className='mt-0.5 block text-xs font-normal text-muted-foreground'>
              只记录投递，之后不能补传简历原件
            </span>
          )}
        </span>
        {current && <Check aria-hidden className='ml-auto' />}
      </DropdownMenuItem>
    )
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger ref={triggerRef} asChild>
        {resultTrigger || (
          <Button
            className={cn(
              'h-9 min-w-28 gap-4 rounded-[9px] bg-foreground text-background hover:bg-foreground/90',
              className,
            )}
          >
            {APPLICATION_STATUS_CONFIG[status].label}
            <ChevronDown aria-hidden className='size-4' />
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align='end'
        sideOffset={8}
        collisionPadding={10}
        className={cn('rounded-xl p-1.5', resultTrigger ? 'w-44' : 'w-60')}
        style={{ animationDuration: `${reduce ? 0 : DURATION.fast}s` }}
        onCloseAutoFocus={(event) => {
          const target = pendingRef.current

          if (!target) return

          pendingRef.current = null
          // 确认框、投递表单和恢复流程都要把焦点交还给菜单按钮。
          event.preventDefault()
          triggerRef.current?.focus({ preventScroll: true })
          onChange(target)
        }}
      >
        {!resultTrigger && (
          <>
            {next && (
              <>
                {option(next)}
                <DropdownMenuSeparator />
              </>
            )}
            <DropdownMenuLabel className='text-xs font-normal text-muted-foreground'>
              切换阶段
            </DropdownMenuLabel>
            {ACTIVE_APPLICATION_STAGES.filter((stage) => stage !== next).map(
              option,
            )}
            <DropdownMenuSeparator />
            <DropdownMenuLabel className='text-xs font-normal text-muted-foreground'>
              结果
            </DropdownMenuLabel>
          </>
        )}
        {TERMINAL_APPLICATION_STATUSES.map(option)}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
