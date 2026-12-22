import type { TextCheck } from './types'
import { ChevronDown, CircleAlert, CircleCheck } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { useIsMobile } from '@/hooks/viewport/use-mobile'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { EditResume } from '../presentation/workspace'

export function Checks({ checks, id }: { checks: TextCheck[]; id: string }) {
  const mobile = useIsMobile()
  const reduced = useReducedMotion()
  const warnings = checks.filter((check) => !check.passed).length
  const [open, setOpen] = useState(false)

  const title = warnings
    ? `${warnings} 项需要核对`
    : `${checks.length} 项检查通过`

  return (
    <Collapsible open={!mobile || open} onOpenChange={setOpen}>
      <div className='space-y-2'>
        {mobile ? (
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <CollapsibleTrigger asChild>
              <Button
                variant='ghost'
                className='h-8 p-0 text-sm font-semibold aria-expanded:bg-transparent'
              >
                {warnings > 0 ? (
                  <CircleAlert className='text-amber-600 dark:text-amber-400' />
                ) : (
                  <CircleCheck className='text-emerald-600 dark:text-emerald-400' />
                )}
                {title}
                <ChevronDown
                  className='group-aria-expanded/button:rotate-180'
                  style={
                    reduced
                      ? undefined
                      : {
                          transition:
                            'transform var(--ui-motion-fast), rotate var(--ui-motion-fast)',
                        }
                  }
                />
              </Button>
            </CollapsibleTrigger>
            <EditResume id={id} />
          </div>
        ) : (
          <div className='space-y-3'>
            <h3 className='text-base font-semibold'>投递前检查</h3>
            <div className='flex gap-1' aria-hidden='true'>
              {checks.map(({ label, passed }) => (
                <span
                  key={label}
                  className={
                    passed
                      ? 'h-1.5 flex-1 rounded-full bg-emerald-600'
                      : 'h-1.5 flex-1 rounded-full bg-amber-500'
                  }
                />
              ))}
            </div>
            <div className='text-sm font-medium'>{title}</div>
          </div>
        )}
        <p className='text-xs leading-5 text-muted-foreground'>
          根据简历表单生成，未解析 PDF。
        </p>
      </div>
      <CollapsibleContent
        inert={mobile && !open}
        className='overflow-hidden'
        style={reduced ? { animationDuration: '0s' } : undefined}
      >
        <ul className='grid divide-y py-3'>
          {checks.map(({ label, hint, passed }) => (
            <li key={label} className='flex items-start gap-2.5 py-3'>
              {passed ? (
                <CircleCheck className='mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400' />
              ) : (
                <CircleAlert className='mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400' />
              )}
              <div className='min-w-0 flex-1 space-y-1'>
                <p className='flex flex-wrap items-center justify-between gap-1 font-medium'>
                  {label}
                  <span
                    className={
                      passed
                        ? 'text-xs font-normal text-muted-foreground'
                        : 'text-xs text-amber-800 dark:text-amber-400'
                    }
                  >
                    {passed ? '已通过' : '需核对'}
                  </span>
                </p>
                {hint && (
                  <p className='text-xs leading-5 text-muted-foreground'>
                    {hint}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
        {!mobile && <EditResume id={id} />}
      </CollapsibleContent>
    </Collapsible>
  )
}
