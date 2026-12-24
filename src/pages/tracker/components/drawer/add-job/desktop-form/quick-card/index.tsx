import { ArrowUpRight } from 'lucide-react'
import { motion } from 'motion/react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import type { ViewMode } from '@/modules/tracker/contracts/jobs'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { CONTENT_SWITCH } from '@/lib/motion'
import { cn } from '@/lib/utils'
import useTrackerStore from '../../../../../store'
import type { AddJobController } from '../../types'
import {
  CancelButton,
  SubmitButton,
  JobStage,
} from '../../../job-editor/job-controls'
import { JobFields, JobMark } from '../../../job-editor/job-fields'
import { useEditorKeys } from '../../../job-editor/use-editor-keys'

export function QuickCard({
  model,
  quick,
}: {
  model: AddJobController
  quick: ViewMode
}) {
  const onKeyDown = useEditorKeys(model, true)
  const reduce = useReducedMotion()

  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, transform: 'translateY(-4px)' }}
      animate={{ opacity: 1, transform: 'translateY(0px)' }}
      transition={reduce ? { duration: 0 } : CONTENT_SWITCH.enter}
    >
      <Card
        role='dialog'
        aria-label='新增职位'
        aria-busy={model.submitting}
        onKeyDown={onKeyDown}
        className={cn(
          '@container/quick min-w-0 rounded-[14px] border border-indigo-400 py-[15px] ring-0 dark:border-indigo-500',
          quick === 'board'
            ? 'min-h-[138px] gap-[17px] px-[13px]'
            : 'min-h-[132px] gap-3 bg-indigo-500/[0.035] px-[15px]',
        )}
      >
        <div className='flex min-w-0 items-start gap-3 @max-[242px]/quick:gap-1.5'>
          <JobMark model={model} quick={quick} />
          <JobFields model={model} quick={quick} />
          <CancelButton model={model} quick={quick} />
        </div>
        <div className='flex flex-wrap items-center gap-1.5'>
          <JobStage model={model} quick={quick} />
          <Button
            type='button'
            variant='ghost'
            className='ml-auto h-8 gap-0.5 px-0.5 text-[13px] text-muted-foreground'
            disabled={model.submitting}
            onClick={() =>
              useTrackerStore
                .getState()
                .openAddDrawer(undefined, model.formData.status)
            }
          >
            补充详情
            <ArrowUpRight
              className='size-3.5 @max-[265px]/quick:hidden'
              aria-hidden
            />
          </Button>
          <SubmitButton model={model} quick={quick} />
        </div>
      </Card>
    </motion.div>
  )
}
