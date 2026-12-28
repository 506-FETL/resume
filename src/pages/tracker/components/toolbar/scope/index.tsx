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
        className='min-w-0 max-w-[206px] flex-1 @min-[380px]/tracker:max-w-[232px]'
      >
        <TabsList
          variant='line'
          aria-label='筛选职位'
          className='w-full justify-between gap-1 px-0 group-data-[orientation=horizontal]/tabs:h-[45px]'
        >
          {scopes.map(({ key, label }) => (
            <TabsTrigger
              key={key}
              id={`tracker-filter-${key}`}
              value={key}
              aria-controls='tracker-mobile-results'
              className='min-w-0 flex-[0_1_auto] gap-1 border-0 px-0 text-[13px] font-medium text-muted-foreground data-[state=active]:font-semibold @max-[296px]/tracker:text-xs @min-[380px]/tracker:text-sm'
            >
              {label}
              {!showArchived &&
                !focused &&
                (key === 'all' || key === 'pending') && (
                  <span className='min-w-0 truncate tabular-nums @max-[296px]/tracker:sr-only'>
                    {key === 'all' ? total : pending}
                  </span>
                )}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
    )

  return (
    <div className='flex shrink-0 items-center gap-1 @max-[460px]/tracker:gap-0 @min-[940px]/tracker:gap-2'>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            id='tracker-focus-filter'
            variant='ghost'
            className='gap-1 rounded-lg px-2.5 @max-[940px]/tracker:px-1.5 @max-[940px]/tracker:text-[13px] @max-[460px]/tracker:px-1 @max-[360px]/tracker:px-0.5 @max-[360px]/tracker:text-xs'
          >
            {showArchived ? '已归档' : focused ? '已关注' : '全部职位'}
            <span className='tabular-nums @max-[360px]/tracker:sr-only'>
              {total}
            </span>
            <ChevronDown className='ml-0.5 size-3.5' />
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
            className='h-4 w-px bg-border @max-[460px]/tracker:hidden'
            aria-hidden
          />
          <Button
            variant='ghost'
            className={cn(
              'gap-1.5 rounded-lg px-2.5 @max-[940px]/tracker:px-1.5 @max-[940px]/tracker:text-[13px] @max-[460px]/tracker:gap-1 @max-[460px]/tracker:px-1',
              target === 'pending' && 'bg-muted text-foreground',
            )}
            aria-label={'定位待跟进职位，' + pending + ' 个'}
            aria-pressed={target === 'pending'}
            disabled={pending === 0}
            onClick={() => locate('pending')}
          >
            <CalendarCheck2 className='size-4 @min-[460px]/tracker:@max-[670px]/tracker:hidden' />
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
