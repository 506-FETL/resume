import { CalendarDays } from 'lucide-react'
import { useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { FormItem, FormLabel } from '@/components/ui/form'
import { Label } from '@/components/ui/label'
import { MonthPicker } from '@/components/ui/month-picker'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'

export function ExperienceDates({
  value = [],
  onChange,
  label,
  allowFutureEnd,
}: {
  value?: string[]
  onChange: (months: string[]) => void
  label: string
  allowFutureEnd: boolean
}) {
  const id = useId()
  const [open, setOpen] = useState<number | null>(null)
  const [start = '', end = ''] = value
  const current = end === '至今'

  function month(index: 0 | 1) {
    const date = index === 0 ? start : end
    const name = index === 0 ? '开始时间' : '结束时间'

    return (
      <Popover
        open={open === index}
        onOpenChange={(next) => setOpen(next ? index : null)}
      >
        <PopoverTrigger asChild>
          <Button
            type='button'
            variant='outline'
            aria-label={date ? name + ' ' + date : name}
            disabled={index === 1 && current}
            className='min-w-0 justify-between px-2 font-normal tabular-nums'
          >
            <span className='truncate'>{date || name}</span>
            <CalendarDays className='hidden size-3.5 text-muted-foreground @min-[345px]/dates:block' />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align={index === 0 ? 'start' : 'center'}
          className='w-auto p-0'
        >
          <MonthPicker
            value={date}
            disableFuture={index === 0 || !allowFutureEnd}
            onChange={(next) => {
              onChange(index === 0 ? [next, end] : [start, next])
              setOpen(null)
            }}
          />
        </PopoverContent>
      </Popover>
    )
  }

  return (
    <FormItem className='col-span-full @container/dates'>
      <FormLabel>{label}</FormLabel>
      <div
        role='group'
        aria-label={label}
        className='grid grid-cols-[1fr_auto_1fr_auto] items-center gap-2'
      >
        {month(0)}
        <span className='text-xs text-muted-foreground'>至</span>
        {month(1)}
        <div className='flex items-center gap-1.5'>
          <Checkbox
            id={id}
            checked={current}
            onCheckedChange={(checked) =>
              onChange([start, checked === true ? '至今' : ''])
            }
          />
          <Label
            htmlFor={id}
            className='min-h-9 cursor-pointer whitespace-nowrap'
          >
            至今
          </Label>
        </div>
      </div>
    </FormItem>
  )
}
