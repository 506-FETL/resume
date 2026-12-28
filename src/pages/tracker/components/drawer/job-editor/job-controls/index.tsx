import type { ViewMode } from '@/modules/tracker/contracts/jobs'
import { CornerDownLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { useDelayedBusy } from '@/hooks/timing/use-delayed-busy'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { APPLICATION_STATUS_CONFIG, BOARD_COLUMNS } from '../../../../const'
import useTrackerStore from '../../../../store'
import { STAGE_ICON } from '../../stage-menu/const'
import type { EditorModel } from '../types'

type ControlProps = {
  model: EditorModel
  quick?: ViewMode
}

export function JobStage({ model, quick }: ControlProps) {
  const { status } = model.formData
  const Icon = STAGE_ICON[status]
  const reduce = useReducedMotion()

  if (model.mode === 'edit')
    return (
      <span className='inline-flex h-8 items-center gap-1.5 text-sm font-medium'>
        <Icon aria-hidden className='size-4' />
        <span className='sr-only'>当前阶段</span>
        {APPLICATION_STATUS_CONFIG[status].label}
      </span>
    )

  return (
    <Select
      value={status}
      onValueChange={(value) => {
        const next = BOARD_COLUMNS.find((column) => column.status === value)

        if (!next || next.status === status) return

        model.handleChange('status', next.status)

        if (quick === 'board')
          useTrackerStore.getState().openQuickAdd(next.status)
      }}
    >
      <SelectTrigger
        size={quick ? 'sm' : 'default'}
        aria-label='申请状态'
        disabled={model.submitting}
        className={cn(
          'font-medium hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 data-[state=open]:bg-muted [&_[data-slot=select-chevron]]:size-3.5',
          quick &&
            'gap-1 px-1.5 text-[13px] @max-[192px]/quick:px-1 @max-[248px]/quick:[&>svg:first-child]:hidden',
        )}
      >
        <Icon aria-hidden className='size-4' />
        <SelectValue>{APPLICATION_STATUS_CONFIG[status].label}</SelectValue>
      </SelectTrigger>
      <SelectContent
        position='popper'
        align='start'
        collisionPadding={8}
        className='min-w-40'
        style={{ animationDuration: `${reduce ? 0 : DURATION.fast}s` }}
      >
        <SelectGroup>
          {BOARD_COLUMNS.map(({ status: stage, label }) => {
            const OptionIcon = STAGE_ICON[stage]

            return (
              <SelectItem key={stage} value={stage} className='min-h-9'>
                <OptionIcon aria-hidden />
                {label}
              </SelectItem>
            )
          })}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}

export function CancelButton({ model, quick }: ControlProps) {
  return (
    <Button
      type='button'
      variant='ghost'
      onClick={model.handleCancel}
      disabled={model.submitting}
      className={
        quick ? 'h-6 px-1 text-[13px] text-muted-foreground' : undefined
      }
    >
      取消
    </Button>
  )
}

export function SubmitButton({ model, quick }: ControlProps) {
  const { formData, submitting, extracting } = model
  const busy = useDelayedBusy(submitting)

  return (
    <Button
      type='button'
      ref={model.mode === 'add' ? model.createButtonRef : undefined}
      aria-busy={submitting}
      aria-keyshortcuts='Control+Enter Meta+Enter'
      disabled={
        submitting ||
        extracting ||
        !formData.position.trim() ||
        (model.mode === 'edit'
          ? !formData.tracker_company_id
          : !formData.company.trim())
      }
      onClick={model.handleSubmit}
      className={cn(
        'disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100',
        quick
          ? 'h-8 gap-1 px-2 text-[13px] @max-[192px]/quick:px-1.5'
          : 'min-w-20 px-3.5 focus-visible:ring-inset',
      )}
    >
      {busy && <Spinner aria-hidden />}
      {model.mode === 'edit' ? '保存' : quick ? '添加' : '添加职位'}
      {quick && !busy && (
        <CornerDownLeft
          aria-hidden
          className='size-3.5 @max-[265px]/quick:hidden'
        />
      )}
    </Button>
  )
}
