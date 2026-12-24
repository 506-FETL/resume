import { ClipboardCheck, ChevronDown } from 'lucide-react'
import { useId } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { cn } from '@/lib/utils'
import useAtsStore from '../../store'

export default function RepairChecklist() {
  const items = useAtsStore((s) => s.currentAtsConfig?.fixChecklist)
  const reportId = useAtsStore((s) => s.currentAtsConfig?.id)
  const pending = useAtsStore((s) => s.pendingChecklist)
  const setDone = useAtsStore((s) => s.setChecklistItem)
  const reduced = useReducedMotion()
  const id = useId()

  if (!items?.length) return null

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant='outline' size='sm' className='group h-8 text-xs'>
          <ClipboardCheck />
          修复清单
          <ChevronDown
            className={cn(
              'size-3.5 group-data-[state=open]:rotate-180',
              !reduced && 'transition-transform duration-(--ui-motion-fast)',
            )}
          />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align='end'
        aria-label='修复清单'
        className='max-h-[min(26rem,var(--radix-popover-content-available-height))] w-[min(21rem,calc(100vw-2rem))] overflow-y-auto overscroll-contain p-0'
        style={reduced ? { animationDuration: '0s' } : undefined}
      >
        <div className='sticky top-0 z-10 space-y-1 border-b bg-popover p-4'>
          <div className='flex items-center justify-between font-semibold'>
            修复清单
            <span className='text-xs font-normal text-muted-foreground tabular-nums'>
              已勾选 {items.filter((item) => item.isDone).length} /{' '}
              {items.length}
            </span>
          </div>
          <p className='text-xs text-muted-foreground'>
            勾选只记录进度，不修改简历。
          </p>
        </div>
        <ul className='divide-y px-4'>
          {items.map((item) => (
            <li key={item.id} className='flex gap-3 py-3'>
              <Checkbox
                id={id + item.id}
                checked={item.isDone}
                disabled={pending.has(reportId + ':' + item.id)}
                onCheckedChange={(value) => setDone(item.id, value === true)}
                className='mt-0.5'
              />
              <label
                htmlFor={id + item.id}
                className='min-w-0 flex-1 cursor-pointer text-sm leading-5 wrap-anywhere'
              >
                <span
                  className={cn(
                    item.isDone && 'text-muted-foreground line-through',
                  )}
                >
                  {item.title}
                </span>
                {item.option === 'optional' && (
                  <span className='ml-2 text-xs text-muted-foreground'>
                    可选
                  </span>
                )}
              </label>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  )
}
