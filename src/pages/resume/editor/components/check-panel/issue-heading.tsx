import { ArrowUpRight, Check } from 'lucide-react'
import type { ResumeCheckIssue } from '@/modules/optimization/domain/checks/types'
import { AccordionTrigger } from '@/components/ui/accordion'
import { Button } from '@/components/ui/button'
import { SECTION_LABELS } from '@/modules/optimization/domain/preparation/const'
import { cn } from '@/lib/utils'
import { CHECK_LEVELS } from '../../utils/check-presentation'
import { editCheckIssue } from '../../utils/check-actions'

export function IssueHeading({
  issue,
  expanded,
  targetCount,
  targetIndex,
  disabled,
}: {
  expanded: boolean
  issue: ResumeCheckIssue
  targetCount: number
  targetIndex: number
  disabled: boolean
}) {
  const level = CHECK_LEVELS[issue.severity]
  const Icon = issue.resolved ? Check : level.icon
  const section = SECTION_LABELS[issue.section]
  const example = issue.kind === 'example'
  const quote = issue.targets[targetIndex]?.quote

  return (
    <div className='flex items-center gap-2 [&>h3]:min-w-0 [&>h3]:flex-1'>
      <AccordionTrigger className='min-w-0 items-center gap-3 py-3.5 text-left hover:no-underline'>
        <span
          className={cn(
            'grid size-8 shrink-0 place-items-center rounded-lg',
            issue.resolved ? 'bg-muted text-muted-foreground' : level.badge,
          )}
        >
          <Icon
            className='size-4'
            aria-label={issue.resolved ? '已处理' : level.label}
          />
        </span>
        <span className='min-w-0 flex-1'>
          <span className='block text-sm font-semibold wrap-anywhere'>
            {example ? section : issue.title}
          </span>
          <span className='mt-1 block truncate text-xs font-normal text-muted-foreground'>
            {[
              issue.source === 'ai' && 'AI 校对',
              example ? '与示例相同' : section,
              targetCount > 1 && targetCount + ' 处',
              !expanded && quote?.slice(0, 64),
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </span>
      </AccordionTrigger>
      {!issue.resolved && targetCount > 0 && issue.source !== 'layout' && (
        <Button
          size='sm'
          variant='ghost'
          className={cn(
            'gap-0.5 text-muted-foreground hover:text-foreground max-md:h-9',
            expanded && 'invisible',
          )}
          disabled={disabled}
          onClick={() => editCheckIssue(issue, targetIndex)}
        >
          修改
          <ArrowUpRight className='size-3.5' />
        </Button>
      )}
    </div>
  )
}
