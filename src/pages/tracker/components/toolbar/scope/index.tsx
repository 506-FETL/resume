import { CalendarCheck2, Check, ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useShallow } from 'zustand/react/shallow'
import { cn } from '@/lib/utils'
import { useTrackerOverview } from '../../../hooks/use-tracker-overview'
import useTrackerStore from '../../../store'

function selectScope(scope: string) {
  useTrackerStore.setState({
    showArchived: scope === 'archived',
    focusedOnly: scope === 'focused',
    metricFilter: scope === 'pending' ? 'pending' : null,
    boardTarget: null,
    selectedIds: new Set(),
  })
}

const scopes = [
  { key: 'all', label: '全部' },
  { key: 'pending', label: '待跟进' },
  { key: 'focused', label: '已关注' },
  { key: 'archived', label: '已归档' },
]

export function JobScope({ board }: { board: boolean }) {
  const { stats, stageCounts, pendingByStage, busy, error, showArchived } =
    useTrackerOverview()

  const { focused, metric, locate, target, status } = useTrackerStore(
    useShallow((state) => ({
      focused: state.focusedOnly,
      metric: state.metricFilter,
      locate: state.locateBoard,
      target: state.boardTarget?.metric,
      status: state.filterStatus,
    })),
  )

  const active = showArchived
    ? 'archived'
    : focused
      ? 'focused'
      : metric === 'pending'
        ? 'pending'
        : 'all'

  const pending =
    busy || error ? '—' : status ? (pendingByStage[status] ?? 0) : stats.pending

  const total =
    busy || error ? '—' : status ? (stageCounts[status] ?? 0) : stats.total

  if (!board)
    return (
      <Tabs
        value={active}
        onValueChange={selectScope}
        className='min-w-0 flex-1'
      >
        <TabsList
          variant='line'
          aria-label='筛选职位'
          className='w-full justify-between gap-1 px-0 group-data-[orientation=horizontal]/tabs:h-[50px]'
        >
          {scopes.map(({ key, label }) => (
            <TabsTrigger
              key={key}
              id={`tracker-filter-${key}`}
              value={key}
              aria-controls='tracker-mobile-results'
              className='flex-none gap-1 border-0 px-0 text-[13px] font-normal data-[state=active]:font-semibold @max-[340px]/tracker:text-xs @min-[370px]/tracker:text-sm'
            >
              {label}
              {!showArchived &&
                !focused &&
                (key === 'all' || key === 'pending') && (
                  <span className='text-[13px] tabular-nums @max-[310px]/tracker:hidden'>
                    {key === 'all' ? total : pending}
                  </span>
                )}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
    )

  return (
    <div className='flex shrink-0 items-center gap-1 text-foreground/75 @max-[460px]/tracker:gap-0 @min-[940px]/tracker:gap-3'>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            id='tracker-focus-filter'
            variant='ghost'
            className='gap-2 rounded-lg px-1.5 @max-[460px]/tracker:gap-1 @max-[460px]/tracker:px-1 @max-[360px]/tracker:px-0.5 @max-[360px]/tracker:text-xs'
          >
            {showArchived ? '已归档' : focused ? '已关注' : '全部职位'}
            <span className='tabular-nums @max-[360px]/tracker:sr-only'>
              {total}
            </span>
            <ChevronDown className='size-3.5 text-muted-foreground' />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align='start' className='w-36 rounded-xl p-1.5'>
          {scopes
            .filter((scope) => scope.key !== 'pending')
            .map(({ key, label }) => (
              <DropdownMenuItem
                key={key}
                className='h-9 rounded-lg'
                onSelect={() => {
                  if (key === active) locate(null)
                  else selectScope(key)
                }}
              >
                {key === 'all' ? '全部职位' : label}
                {key === active && <Check className='ml-auto' />}
              </DropdownMenuItem>
            ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {!showArchived && (
        <>
          <span
            className='h-3.5 w-px bg-border @max-[460px]/tracker:hidden'
            aria-hidden
          />
          <Button
            variant='ghost'
            className={cn(
              'gap-2 rounded-lg px-1.5 @max-[460px]/tracker:gap-1 @max-[460px]/tracker:px-1',
              target === 'pending' &&
                'bg-indigo-500/10 text-indigo-600 dark:text-indigo-300',
            )}
            aria-label={'定位待跟进职位，' + pending + ' 个'}
            aria-pressed={target === 'pending'}
            disabled={pending === 0}
            onClick={() => locate('pending')}
          >
            <CalendarCheck2 className='size-[17px] @min-[460px]/tracker:@max-[820px]/tracker:hidden' />
            <span className='@max-[460px]/tracker:hidden'>待跟进</span>
            <span className='tabular-nums @max-[360px]/tracker:hidden'>
              {pending}
            </span>
          </Button>
        </>
      )}
    </div>
  )
}
