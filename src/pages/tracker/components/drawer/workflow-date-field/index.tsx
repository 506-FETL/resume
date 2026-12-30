import dayjs from 'dayjs'
import { CalendarIcon, ChevronDown, X } from 'lucide-react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { TrackerCalendar } from '../deferred-calendar'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { DURATION, EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'

interface WorkflowDateFieldProps {
  compact?: boolean
  label: string
  value: string | null
  onChange: (value: string | null) => void
}

export default function WorkflowDateField({
  compact,
  label,
  value,
  onChange,
}: WorkflowDateFieldProps) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const reduce = useReducedMotion()

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && contentRef.current?.contains(document.activeElement))
      triggerRef.current?.focus({ preventScroll: true })

    setOpen(nextOpen)
  }

  const date = value ? dayjs(value) : null

  const dateLabel = date?.format(
    date.year() === dayjs().year() ? 'M 月 D 日' : 'YYYY 年 M 月 D 日',
  )

  const clear = (
    <Button
      type='button'
      variant='ghost'
      size={compact ? 'sm' : 'icon-sm'}
      aria-label={`清除${label}`}
      disabled={!value}
      onClick={() => {
        onChange(null)
        handleOpenChange(false)
      }}
    >
      <X className='size-3.5' />
      {compact && '清除日期'}
    </Button>
  )

  return (
    <div className='space-y-2'>
      {!compact && (
        <div className='text-xs font-medium text-muted-foreground'>{label}</div>
      )}
      <div className='flex items-center gap-1'>
        <Popover open={open} onOpenChange={handleOpenChange}>
          <PopoverTrigger asChild>
            <Button
              ref={triggerRef}
              type='button'
              variant='outline'
              aria-label={`${label}：${value || '未设置'}`}
              className={cn(
                'min-w-44 justify-start font-normal',
                compact && 'min-w-0 gap-2 rounded-[9px] px-3 shadow-none',
                !value && 'text-muted-foreground',
              )}
            >
              <CalendarIcon className='size-4' />
              {compact
                ? dateLabel
                  ? `${dateLabel} ${label.slice(0, 2)}`
                  : `选择${label}`
                : value || '选择日期'}
              {compact && (
                <ChevronDown className='ml-2 size-3.5 text-muted-foreground' />
              )}
            </Button>
          </PopoverTrigger>
          <PopoverContent
            ref={contentRef}
            inert={!open}
            className='w-auto p-0'
            align='start'
            style={{
              animationDuration: `${reduce ? 0 : open ? DURATION.base : DURATION.fast}s`,
              animationTimingFunction: `cubic-bezier(${(open ? EASE.out : EASE.in).join(',')})`,
            }}
          >
            <TrackerCalendar
              mode='single'
              defaultMonth={date?.toDate()}
              selected={value ? dayjs(value).toDate() : undefined}
              onSelect={(date) => {
                onChange(date ? dayjs(date).format('YYYY-MM-DD') : null)
                handleOpenChange(false)
              }}
            />
            {compact && (
              <div className='flex justify-end border-t p-2'>{clear}</div>
            )}
          </PopoverContent>
        </Popover>
        {!compact && clear}
      </div>
    </div>
  )
}
