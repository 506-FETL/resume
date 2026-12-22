import type { ApplicationStatus } from '@/modules/tracker/contracts/jobs'
import { ArrowDown, ArrowUp, ArrowUpDown, ListFilter } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  APPLICATION_STATUS_CONFIG,
  APPLICATION_STATUS_DOT_CLASSES,
  APPLICATION_STATUS_ORDER,
  TRACKER_SORT_OPTIONS,
} from '../../const'
import useTrackerStore from '../../store'
import { useTrackerOverview } from '../../hooks/use-tracker-overview'

const ALL_VALUE = '__all__'

const ALL_FILTER_STATUSES: (ApplicationStatus | null)[] = [
  null,
  ...APPLICATION_STATUS_ORDER,
  'rejected',
]

export default function FilterMenu({ mobile = false }: { mobile?: boolean }) {
  const {
    filterStatus,
    metricFilter,
    setFilterStatus,
    groupByCompany,
    setGroupByCompany,
  } = useTrackerStore(
    useShallow((state) => ({
      filterStatus: state.filterStatus,
      metricFilter: state.metricFilter,
      setFilterStatus: state.setFilterStatus,
      groupByCompany: state.groupByCompany,
      setGroupByCompany: state.setGroupByCompany,
    })),
  )

  const { sortBy, sortDir, setSort } = useTrackerStore(
    useShallow((state) => ({
      sortBy: state.sortBy,
      sortDir: state.sortDir,
      setSort: state.setSort,
    })),
  )

  const current = filterStatus ?? (metricFilter ? '' : ALL_VALUE)

  const activeLabel = filterStatus
    ? APPLICATION_STATUS_CONFIG[filterStatus].label
    : metricFilter
      ? '按阶段筛选'
      : '全部阶段'

  const sortLabel = TRACKER_SORT_OPTIONS.find(
    (option) => option.value === sortBy,
  )?.label

  const directionLabel = sortDir === 'asc' ? '升序' : '降序'

  const { stats, stageCounts, busy, error } = useTrackerOverview()

  const getCount = (status: ApplicationStatus | null) =>
    busy || error
      ? '—'
      : status === null
        ? stats.total
        : (stageCounts[status] ?? 0)

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant={mobile ? 'ghost' : 'outline'}
          size={mobile ? 'icon' : 'sm'}
          aria-label={
            mobile
              ? `排序与分组：${sortLabel}，${directionLabel}${groupByCompany ? '，按公司分组' : ''}`
              : activeLabel
          }
          className={
            mobile
              ? 'size-11 shrink-0 rounded-xl text-muted-foreground'
              : 'relative h-9 shrink-0 gap-1.5 rounded-lg px-2.5 shadow-none sm:px-3 @max-[590px]/tracker:px-2.5'
          }
        >
          {mobile ? (
            <ArrowUpDown className='size-4' />
          ) : (
            <ListFilter className='size-4 @max-[590px]/tracker:hidden' />
          )}
          {!mobile && <span>{activeLabel}</span>}
          {!mobile && filterStatus && (
            <Badge
              variant='secondary'
              className='ml-0.5 hidden rounded-full px-1.5 sm:inline-flex @max-[590px]/tracker:hidden'
            >
              {getCount(filterStatus)}
            </Badge>
          )}
          {!mobile && filterStatus && (
            <span
              aria-hidden='true'
              className='absolute top-1 right-1 size-1.5 rounded-full bg-primary sm:hidden'
            />
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align='end'
        className={
          mobile
            ? 'max-h-[min(36rem,75dvh)] w-60 overflow-y-auto p-1.5'
            : 'w-44'
        }
      >
        {mobile ? (
          <>
            <DropdownMenuLabel>显示职位</DropdownMenuLabel>
            <DropdownMenuCheckboxItem
              checked={groupByCompany}
              onCheckedChange={setGroupByCompany}
            >
              按公司分组
            </DropdownMenuCheckboxItem>
          </>
        ) : (
          <>
            <DropdownMenuLabel>按阶段筛选</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuRadioGroup
              value={current}
              onValueChange={(value) =>
                setFilterStatus(
                  value === ALL_VALUE
                    ? null
                    : (value as NonNullable<typeof filterStatus>),
                )
              }
            >
              {ALL_FILTER_STATUSES.map((status) => {
                const value = status ?? ALL_VALUE

                const label =
                  status === null
                    ? '全部'
                    : APPLICATION_STATUS_CONFIG[status].label

                return (
                  <DropdownMenuRadioItem
                    key={value}
                    value={value}
                    className='justify-between'
                  >
                    <span className='flex items-center gap-2'>
                      {status && (
                        <span
                          aria-hidden='true'
                          className={`size-1.5 rounded-full ${APPLICATION_STATUS_DOT_CLASSES[status]}`}
                        />
                      )}
                      {label}
                    </span>
                    <span className='text-xs text-muted-foreground'>
                      {getCount(status)}
                    </span>
                  </DropdownMenuRadioItem>
                )
              })}
            </DropdownMenuRadioGroup>
          </>
        )}
        {mobile && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>排序方式</DropdownMenuLabel>
            {TRACKER_SORT_OPTIONS.map((option) => (
              <DropdownMenuItem
                key={option.value}
                onSelect={() => setSort(option.value)}
                aria-label={
                  sortBy === option.value
                    ? `${option.label}，当前${directionLabel}，再次选择切换方向`
                    : option.label
                }
                className='justify-between pl-8'
              >
                <span
                  className={
                    sortBy === option.value
                      ? 'font-medium text-foreground'
                      : 'text-muted-foreground'
                  }
                >
                  {option.label}
                </span>
                {sortBy === option.value &&
                  (sortDir === 'asc' ? (
                    <ArrowUp className='size-3.5' />
                  ) : (
                    <ArrowDown className='size-3.5' />
                  ))}
              </DropdownMenuItem>
            ))}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
