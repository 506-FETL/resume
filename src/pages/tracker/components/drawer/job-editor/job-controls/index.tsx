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
      <span className='inline-flex h-9 items-center gap-2 rounded-[9px] bg-[#f4f4f8] px-3 text-sm font-semibold dark:bg-muted'>
        <Icon aria-hidden className='size-4' />
        <span className='text-[13px] font-normal text-muted-foreground'>
          阶段
        </span>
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
          'rounded-[9px] border-transparent font-semibold shadow-none focus-visible:ring-2 focus-visible:ring-indigo-400/50 [&_[data-slot=select-chevron]]:size-3.5',
          quick
            ? 'gap-1 bg-indigo-500/10 px-1.5 text-[13px] text-indigo-900 hover:bg-indigo-500/15 dark:text-indigo-200 @max-[248px]/quick:[&>svg:first-child]:hidden'
            : 'gap-2 bg-[#f4f4f8] px-3 hover:bg-indigo-500/10 data-[state=open]:bg-indigo-500/10 dark:bg-muted',
        )}
      >
        <Icon aria-hidden className='size-4' />
        {!quick && (
          <span
            aria-hidden
            className="text-[13px] font-normal text-muted-foreground before:content-['阶段']"
          />
        )}
        <SelectValue>{APPLICATION_STATUS_CONFIG[status].label}</SelectValue>
      </SelectTrigger>
      <SelectContent
        position='popper'
        align='start'
        collisionPadding={8}
        className='min-w-44 rounded-xl'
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
      className={cn(
        'text-muted-foreground',
        quick ? 'h-6 px-1 text-[13px]' : 'h-[38px] px-3 text-[14.5px]',
      )}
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
        'rounded-[9px] bg-foreground text-background hover:bg-foreground/85 disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100',
        quick
          ? 'h-8 gap-1.5 px-2 text-[13.5px]'
          : 'h-[38px] min-w-[104px] px-4 text-[14.5px]',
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
