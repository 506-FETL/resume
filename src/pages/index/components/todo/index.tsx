import type { DashboardAction } from '../../insights'
import { ChevronRight, PencilRuler, Search, Send } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { TodoSkeleton } from '@/modules/workspace/dashboard/skeleton'
import { TodayHeading } from '@/modules/workspace/dashboard/layout'

export function TodoCard({
  actions,
  loading,
  unavailable,
}: {
  actions: DashboardAction[]
  loading: boolean
  unavailable: boolean
}) {
  return (
    <section aria-label='今日待办' className='min-w-0'>
      <TodayHeading />
      <div className='mt-3'>
        {actions.map((action) => {
          const Icon =
            action.id === 'ats-todo'
              ? PencilRuler
              : action.id === 'no-ats'
                ? Search
                : Send

          return (
            <div key={action.id} className='border-b'>
              <Button
                variant='ghost'
                asChild
                className='min-h-14 w-full justify-start gap-3 px-1 text-left'
              >
                <Link to={action.to}>
                  <Icon
                    aria-hidden
                    className={
                      action.id === 'ats-todo'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-muted-foreground'
                    }
                  />
                  <span>{action.label}</span>
                  <span className='ml-auto flex items-baseline gap-1'>
                    <strong className='text-base font-semibold tabular-nums'>
                      {action.count}
                    </strong>
                    <span className='text-xs text-muted-foreground'>
                      {action.unit}
                    </span>
                  </span>
                  <ChevronRight
                    aria-hidden
                    className='size-3.5 text-muted-foreground'
                  />
                </Link>
              </Button>
            </div>
          )
        })}
        {loading && !unavailable && !actions.length ? (
          <TodoSkeleton />
        ) : unavailable || loading || !actions.length ? (
          <p role='status' className='py-3 text-sm text-muted-foreground'>
            {unavailable
              ? '部分待办暂不可用'
              : loading
                ? '其余待办正在加载'
                : '暂无待办'}
          </p>
        ) : null}
      </div>
    </section>
  )
}
