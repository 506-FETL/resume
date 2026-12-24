import {
  ArrowDown,
  ArrowUp,
  Building2,
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronDown,
  Clock3,
  Columns3,
  GripVertical,
  Hourglass,
  ListFilter,
  Star,
} from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { TRACKER_SORT_OPTIONS } from '../../const'
import useTrackerStore from '../../store'

const boardOptions = [
  { value: 'manual', label: '手动排序' },
  { value: 'updated', label: '最近更新' },
  { value: 'followUp', label: '跟进时间' },
  { value: 'company', label: '公司名称' },
  { value: 'focused', label: '关注优先' },
] as const

const sortIcons = {
  manual: GripVertical,
  updated: Clock3,
  followUp: CalendarDays,
  company: Building2,
  focused: Star,
  created: CalendarPlus,
  days: Hourglass,
  status: Columns3,
}

export default function SortMenu({ board }: { board: boolean }) {
  const {
    sortBy,
    sortDir,
    setSort,
    boardSort,
    groupByCompany,
    setGroupByCompany,
  } = useTrackerStore(
    useShallow((state) => ({
      sortBy: state.sortBy,
      sortDir: state.sortDir,
      setSort: state.setSort,
      boardSort: state.boardSort,
      groupByCompany: state.groupByCompany,
      setGroupByCompany: state.setGroupByCompany,
    })),
  )

  const options = board ? boardOptions : TRACKER_SORT_OPTIONS
  const active = board ? boardSort : sortBy
  const label = options.find((o) => o.value === active)?.label
  const direction = sortDir === 'asc' ? '升序' : '降序'

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant='ghost'
          aria-label={
            board
              ? '列内排序：' + label
              : '排序与分组：' +
                label +
                (active === 'focused' ? '' : '，' + direction) +
                (groupByCompany ? '，按公司分组' : '')
          }
          className={cn(
            'gap-2 rounded-lg px-2 text-foreground/75 aria-expanded:bg-indigo-500/10 aria-expanded:text-indigo-600 dark:aria-expanded:text-indigo-300',
            !board && 'size-8 px-0',
          )}
        >
          <ListFilter className='size-[17px]' />
          {board && (
            <>
              <span className='hidden @min-[1020px]/tracker:block'>
                {label}
              </span>
              <ChevronDown className='hidden size-3.5 @min-[1020px]/tracker:block' />
              <span className='hidden @min-[780px]/tracker:block @min-[1020px]/tracker:hidden'>
                排序
              </span>
            </>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align={board ? 'start' : 'end'}
        className='w-[188px] rounded-xl p-1.5'
      >
        <DropdownMenuLabel className='py-2 text-[13px] text-muted-foreground'>
          {board ? '列内排序' : '排序方式'}
        </DropdownMenuLabel>
        {options.map(({ value, label }) => {
          const isActive = value === active
          const Icon = sortIcons[value]

          return (
            <DropdownMenuItem
              key={value}
              aria-label={
                isActive && !board && value !== 'focused'
                  ? label + '，当前' + direction + '，再次选择切换方向'
                  : label
              }
              onSelect={() => {
                if (board) {
                  const option = boardOptions.find(
                    (item) => item.value === value,
                  )

                  if (option)
                    useTrackerStore.setState({ boardSort: option.value })
                } else if (
                  value !== 'manual' &&
                  !(isActive && value === 'focused')
                )
                  setSort(value)
              }}
              className={cn(
                'min-h-[38px] gap-2.5 rounded-lg px-2.5',
                isActive &&
                  'bg-indigo-500/[0.07] font-medium text-indigo-600 dark:text-indigo-300',
              )}
            >
              <Icon />
              {label}
              {isActive && (
                <span className='ml-auto'>
                  {board || value === 'focused' ? (
                    <Check />
                  ) : sortDir === 'asc' ? (
                    <ArrowUp />
                  ) : (
                    <ArrowDown />
                  )}
                </span>
              )}
            </DropdownMenuItem>
          )
        })}
        {!board && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuCheckboxItem
              checked={groupByCompany}
              onCheckedChange={setGroupByCompany}
            >
              按公司分组
            </DropdownMenuCheckboxItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
