import type { DashboardResources } from '../../insights'
import {
  Bell,
  ChevronDown,
  ChevronRight,
  Flag,
  MessagesSquare,
  BellRing,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleTrigger,
  CollapsibleContent,
} from '@/components/ui/collapsible'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DashboardPriorityContentSkeleton } from '@/app/page-skeletons/dashboard'
import { jobContextUrl } from '@/routes/tracker/job-context-url'
import { buildJobPriorities } from '../../job-priorities'

export default function JobPriorities({
  resource,
}: {
  resource: DashboardResources['jobs']
}) {
  const reduced = useReducedMotion()

  if (!resource.hasLoaded) {
    return resource.error ? null : <DashboardPriorityContentSkeleton />
  }

  const { data } = resource
  const { interviews, followUps, focused } = buildJobPriorities(data)

  const sections = [
    {
      title: '下一场面试',
      icon: MessagesSquare,
      color: 'text-violet-500 dark:text-violet-400',
      items: interviews,
      count: interviews.length,
      empty: '暂无已安排的面试',
      to: '/tracker',
    },
    {
      title: '到期跟进',
      icon: BellRing,
      color: 'text-amber-600 dark:text-amber-400',
      items: followUps,
      count: data.pending,
      empty: '暂无待跟进岗位',
      to: '/tracker',
    },
    {
      title: '重点关注',
      icon: Flag,
      color: 'text-red-500 dark:text-red-400',
      items: focused,
      count: data.focusedCount,
      empty: '暂无重点岗位',
      to: '/tracker?focus=1',
    },
  ]

  const hasJobs = sections.some(
    (section) => section.count > 0 || section.items.length > 0,
  )

  const list = sections.map(
    ({ title, icon: Icon, color, items, count, empty, to }) => (
      <div key={title} className='min-w-0'>
        <Button
          asChild
          variant='ghost'
          className='w-full justify-start gap-2 px-1 text-[13px]'
        >
          <Link to={to} aria-label={`查看全部${title}`}>
            <Icon aria-hidden className={color} />
            {title}
            {count > 0 && <span className='tabular-nums'>{count}</span>}
            <span className='ml-auto text-xs font-normal text-muted-foreground'>
              {count || items.length ? '查看全部' : hasJobs ? '暂无' : empty}
            </span>
            <ChevronRight
              className='size-3.5 text-muted-foreground'
              aria-hidden
            />
          </Link>
        </Button>
        {items.map((item) => (
          <Button
            key={item.id}
            variant='ghost'
            asChild
            className='h-auto w-full justify-start px-1 py-1.5 pl-7 text-left'
          >
            <Link to={item.to}>
              <span className='min-w-0 flex-1'>
                <span className='block truncate'>{item.title}</span>
                <span className='block truncate text-xs font-normal text-muted-foreground'>
                  {item.detail}
                </span>
              </span>
              <ChevronRight
                className='size-3.5 text-muted-foreground'
                aria-hidden
              />
            </Link>
          </Button>
        ))}
        {title === '到期跟进' &&
          count > 0 &&
          !items.length &&
          data.firstPendingId && (
            <Button variant='link' asChild>
              <Link
                to={jobContextUrl('/tracker', data.firstPendingId, {
                  tab: 'follow-up',
                })}
              >
                跟进岗位
              </Link>
            </Button>
          )}
      </div>
    ),
  )

  return (
    <section aria-label='求职提醒' className='-mt-3 min-w-0'>
      {hasJobs ? (
        list
      ) : (
        <Collapsible>
          <CollapsibleTrigger asChild>
            <Button
              variant='ghost'
              className='group h-10 w-full justify-start gap-3 px-1 text-[13px] font-normal text-muted-foreground aria-expanded:bg-transparent'
            >
              <Bell aria-hidden />
              求职提醒<span className='ml-auto'>暂无提醒</span>
              <ChevronDown
                aria-hidden
                className={
                  reduced
                    ? 'group-data-[state=open]:rotate-180'
                    : 'transition-transform duration-(--ui-motion-base) ease-(--ui-motion-enter-ease) group-data-[state=open]:rotate-180'
                }
              />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent
            className={
              reduced
                ? 'data-[state=open]:animate-none data-[state=closed]:animate-none'
                : ''
            }
          >
            {list}
          </CollapsibleContent>
        </Collapsible>
      )}
    </section>
  )
}
