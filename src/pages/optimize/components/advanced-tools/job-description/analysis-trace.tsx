import type { AnalysisState } from '@/pages/optimize/types'
import { Brain, Check, ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleTrigger,
  CollapsibleContent,
} from '@/components/ui/collapsible'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { cn } from '@/lib/utils'
import {
  ToolMetaBadge,
  ToolPanelBody,
  ToolPanelCard,
  ToolPanelHeader,
} from '../shared/primitives'
import { JOB_DESCRIPTION_ANALYSIS_STEPS } from './const'

interface Props {
  analysisError: string | null
  analysisOpen: boolean
  analysisState: AnalysisState
  onAnalysisOpenChange: (open: boolean) => void
}

export default function AnalysisTrace({
  analysisError,
  analysisOpen,
  analysisState,
  onAnalysisOpenChange,
}: Props) {
  const reduced = useReducedMotion()

  if (analysisError)
    return (
      <div
        role='alert'
        className='rounded-lg bg-destructive/5 p-3 text-sm leading-6 text-destructive'
      >
        {analysisError}
      </div>
    )

  const done = analysisState.status === 'complete'

  const position = JOB_DESCRIPTION_ANALYSIS_STEPS.findIndex(
    ({ activeStatus }) => [activeStatus].flat().includes(analysisState.status),
  )

  return (
    <ToolPanelCard>
      <ToolPanelHeader
        title='AI 比对'
        icon={Brain}
        badge={
          <ToolMetaBadge tone={done ? 'success' : 'primary'}>
            <span role='status'>
              {done
                ? '已完成'
                : JOB_DESCRIPTION_ANALYSIS_STEPS[position]?.label || '分析中'}
            </span>
          </ToolMetaBadge>
        }
      />
      <ToolPanelBody>
        <Collapsible open={analysisOpen} onOpenChange={onAnalysisOpenChange}>
          <CollapsibleTrigger asChild>
            <Button
              variant='outline'
              size='sm'
              className='w-full justify-between'
            >
              {analysisOpen ? '收起进度' : '查看比对进度'}
              <ChevronDown
                className={cn(
                  'group-aria-expanded/button:rotate-180',
                  !reduced &&
                    'transition-transform duration-(--ui-motion-fast)',
                )}
              />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent
            inert={!analysisOpen}
            className='overflow-hidden'
            style={reduced ? { animationDuration: '0s' } : undefined}
          >
            <ol className='space-y-3 pt-4 text-sm'>
              {JOB_DESCRIPTION_ANALYSIS_STEPS.map(
                ({ id, icon: Icon, label }, index) => {
                  const complete = done || index < position
                  const current = !done && index === position

                  return (
                    <li
                      key={id}
                      aria-current={current ? 'step' : undefined}
                      className={cn(
                        'flex items-center gap-2',
                        !current && 'text-muted-foreground',
                      )}
                    >
                      {complete ? (
                        <Check
                          aria-label='完成'
                          className='size-4 shrink-0 text-emerald-600 dark:text-emerald-400'
                        />
                      ) : (
                        <Icon aria-hidden className='size-4 shrink-0' />
                      )}
                      {label}
                    </li>
                  )
                },
              )}
            </ol>
          </CollapsibleContent>
        </Collapsible>
      </ToolPanelBody>
    </ToolPanelCard>
  )
}
