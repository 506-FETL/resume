import type { ActivityDay } from '../../../insights'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { cn } from '@/lib/utils'
import { localDateKey } from '@/modules/workspace/domain/week'

const levels = [4, 3, 2, 1, 0]

function activityCount(count: number | null) {
  return count === null ? '未知' : `${count} 次`
}

export default function ActivityChart({
  activity,
}: {
  activity: ActivityDay[]
}) {
  const today = localDateKey(new Date())
  const reduced = useReducedMotion()
  // 少量活动时每格一次，超过五次则整周共用同一比例。
  const peak = Math.max(levels.length, ...activity.map((day) => day.total))
  const scale = levels.length / peak

  return (
    <div className='flex grow justify-between'>
      {activity.map((day) => {
        const summary = `编辑 ${activityCount(day.edits)}，投递 ${activityCount(day.applies)}`

        return (
          <Popover key={day.date}>
            <PopoverTrigger asChild>
              <Button
                variant='ghost'
                aria-current={day.date === today ? 'date' : undefined}
                aria-label={`${day.date} 周${day.label}，${summary}`}
                className='group h-auto min-h-24 w-[12%] max-w-12 flex-col gap-2 border-0 px-0 py-2 text-xs font-normal text-muted-foreground hover:bg-transparent aria-[current=date]:font-semibold aria-[current=date]:text-foreground aria-expanded:bg-transparent dark:hover:bg-transparent'
              >
                <span
                  aria-hidden
                  className='grid w-4/5 max-w-9 grow grid-rows-5 gap-[3px]'
                >
                  {levels.map((level) => {
                    const fill = Math.min(
                      1,
                      Math.max(0, day.total * scale - level),
                    )

                    const edits = Math.min(
                      1,
                      Math.max(0, (day.edits ?? 0) * scale - level),
                    )

                    return (
                      <span
                        key={level}
                        data-activity-cell={fill ? 'active' : 'empty'}
                        className={cn(
                          'relative min-h-[9px] overflow-hidden rounded-[2px] bg-foreground/10 group-hover:bg-foreground/20 group-aria-expanded:bg-foreground/20',
                          !reduced &&
                            'transition-colors duration-(--ui-motion-fast)',
                        )}
                      >
                        {fill > 0 && (
                          <span
                            className='absolute inset-x-0 bottom-0 bg-muted-foreground'
                            style={{ height: `${fill * 100}%` }}
                          />
                        )}
                        {edits > 0 && (
                          <span
                            className='absolute inset-x-0 bottom-0 bg-foreground'
                            style={{ height: `${edits * 100}%` }}
                          />
                        )}
                      </span>
                    )
                  })}
                </span>
                {day.label}
              </Button>
            </PopoverTrigger>
            <PopoverContent
              side='top'
              aria-label={`周${day.label}的活动`}
              className={cn(
                'w-auto gap-1 p-3 text-xs tabular-nums',
                reduced &&
                  'data-[state=open]:animate-none data-[state=closed]:animate-none',
              )}
            >
              <time dateTime={day.date} className='text-muted-foreground'>
                {day.date} 周{day.label}
              </time>
              {summary}
            </PopoverContent>
          </Popover>
        )
      })}
    </div>
  )
}
