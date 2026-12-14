import type { TextCheck } from './types'
import { ChevronDown, CircleAlert, CircleCheck } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { useIsMobile } from '@/hooks/use-mobile'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { EditResume } from '../shared/workspace'

export function Checks({ checks, id }: { checks: TextCheck[]; id: string }) {
  const mobile = useIsMobile()
  const reduced = useReducedMotion()
  const warnings = checks.filter((check) => !check.passed).length
  const [open, setOpen] = useState(warnings > 0)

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
          <h3 className='text-lg font-semibold'>{title}</h3>
        )}
        <p className='text-xs leading-5 text-muted-foreground'>
          预览来自简历表单，未解析 PDF。
        </p>
      </div>
      <CollapsibleContent
        inert={mobile && !open}
        className='overflow-hidden'
        style={reduced ? { animationDuration: '0s' } : undefined}
      >
        <ul className='grid gap-4 py-5 max-md:grid-cols-2'>
          {checks.map(({ label, hint, passed }) => (
            <li key={label} className='flex items-start gap-2.5'>
              {passed ? (
                <CircleCheck className='mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400' />
              ) : (
                <CircleAlert className='mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400' />
              )}
              <div className='space-y-1'>
                <p className='font-medium'>
                  {label}
                  <span className='sr-only'>
                    {passed ? '，已通过' : '，需核对'}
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
