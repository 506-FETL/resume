import { useTrackerPages } from '@/pages/tracker/hooks/use-tracker-jobs'
import { useTrackerOverview } from '../../hooks/use-tracker-overview'
import { Archive, CheckSquare, Flag } from 'lucide-react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { useShallow } from 'zustand/react/shallow'
import { Button } from '@/components/ui/button'
import { TrackerSearch } from './search'
import { useIsMobile } from '@/hooks/viewport/use-mobile'
import { DURATION, EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'
import useTrackerStore from '../../store'
import BatchActions from '../batch-actions'
import { BoardNavigation } from './board-navigation'
import { CompanyPicker } from '../drawer/company-picker'
import MobileStageFilter from '../mobile-stage-filter'
import OverviewBar from '../overview-bar'
import FilterMenu from './filter-menu'
import SortMenu from './sort-menu'

export default function TrackerToolbar({
  visibleCount,
  board,
}: {
  visibleCount: number | null
  board: HTMLDivElement | null
}) {
  const {
    viewMode,
    showArchived,
    setShowArchived,
    isSelectMode,
    enterSelectMode,
    exitSelectMode,
    filterCompany,
    focusedOnly,
    setFilterCompany,
    groupByCompany,
    setGroupByCompany,
  } = useTrackerStore(
    useShallow((state) => ({
      viewMode: state.viewMode,
      showArchived: state.showArchived,
      setShowArchived: state.setShowArchived,
      isSelectMode: state.isSelectMode,
      enterSelectMode: state.enterSelectMode,
      exitSelectMode: state.exitSelectMode,
      filterCompany: state.filterCompany,
      focusedOnly: state.focusedOnly,
      setFilterCompany: state.setFilterCompany,
      groupByCompany: state.groupByCompany,
      setGroupByCompany: state.setGroupByCompany,
    })),
  )

  const { error, isInitialized } = useTrackerPages()
  const reduce = useReducedMotion()
  const isMobile = useIsMobile()
  const effectiveViewMode = isMobile ? 'list' : viewMode

  const { archivedCount } = useTrackerOverview()

  const busy = !isInitialized && !error

  const actionTransition = {
    transitionDuration: `${reduce ? 0 : DURATION.fast}s`,
    transitionTimingFunction: `cubic-bezier(${EASE.out.join(',')})`,
  }

  const actionTools = (
    <div
      role='group'
      aria-label='职位工具'
      className='flex shrink-0 items-center'
    >
      <Button
        title='重点关注'
        id='tracker-focus-filter'
        variant={focusedOnly ? 'secondary' : 'ghost'}
        size='icon'
        aria-label='重点关注'
        aria-pressed={focusedOnly}
        className={cn(
          'size-9 rounded-lg md:@min-[620px]/tracker:[@media(pointer:coarse)]:size-11',
          focusedOnly
            ? 'text-red-600 hover:text-red-600 dark:text-red-400 dark:hover:text-red-400'
            : 'text-muted-foreground',
        )}
        style={actionTransition}
        onClick={() => useTrackerStore.getState().setFocusedOnly(!focusedOnly)}
      >
        <Flag
          className='size-4'
          fill={focusedOnly ? 'currentColor' : 'none'}
          aria-hidden
        />
      </Button>
      <Button
        title='已归档'
        variant={showArchived ? 'secondary' : 'ghost'}
        size='icon'
        className={cn(
          'size-9 rounded-lg md:@min-[620px]/tracker:[@media(pointer:coarse)]:size-11',
          !showArchived && 'text-muted-foreground',
        )}
        style={actionTransition}
        aria-label={
          archivedCount === null ? '已归档' : `已归档，${archivedCount} 个职位`
        }
        aria-pressed={showArchived}
        onClick={() => setShowArchived(!showArchived)}
      >
        <Archive className='size-4' aria-hidden />
      </Button>
      <Button
        variant={isSelectMode ? 'secondary' : 'ghost'}
        size='icon'
        className={cn(
          'size-9 rounded-lg md:@min-[620px]/tracker:[@media(pointer:coarse)]:size-11',
          !isSelectMode && 'text-muted-foreground',
        )}
        style={actionTransition}
        aria-pressed={isSelectMode}
        title='批量管理'
        id='tracker-batch-toggle'
        aria-label={isSelectMode ? '退出批量管理' : '批量管理'}
        onClick={isSelectMode ? exitSelectMode : enterSelectMode}
      >
        <CheckSquare className='size-4' aria-hidden />
      </Button>
    </div>
  )

  const listTools = (
    <>
      <Button
        variant={groupByCompany ? 'secondary' : 'ghost'}
        size='sm'
        className='px-2 text-xs'
        aria-pressed={groupByCompany}
        onClick={() => setGroupByCompany(!groupByCompany)}
      >
        按公司分组
      </Button>
      <SortMenu />
    </>
  )

  return (
    <div className='mb-3 shrink-0 [@media(max-height:570px)]:max-h-[calc(100%-6rem)] [@media(max-height:570px)]:overflow-y-auto [@media(max-height:570px)]:overscroll-contain'>
      <div className='flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2'>
        <span className='sr-only' role='status'>
          {busy
            ? '正在加载职位'
            : error && !isInitialized
              ? '职位数量暂不可用'
              : visibleCount === null
                ? '职位数量暂不可用'
                : `当前显示 ${visibleCount} 个职位`}
        </span>
        {!isMobile && <OverviewBar />}
        <div
          className={cn(
            'order-1 flex w-full min-w-0 flex-wrap items-center gap-x-2 gap-y-1',
            effectiveViewMode === 'board'
              ? '@min-[1080px]/tracker:order-none @min-[1080px]/tracker:ml-auto @min-[1080px]/tracker:w-auto'
              : '@min-[1190px]/tracker:order-none @min-[1190px]/tracker:ml-auto @min-[1190px]/tracker:w-auto',
          )}
        >
          <div className='flex min-w-0 basis-full items-center gap-2 md:max-w-md md:flex-[1_1_14rem] @min-[1080px]/tracker:w-[19rem] @min-[1080px]/tracker:flex-none'>
            <TrackerSearch isMobile={isMobile} />
            <FilterMenu mobile={isMobile} />
          </div>
          {isMobile && (
            <div className='basis-full'>
              <MobileStageFilter />
            </div>
          )}
          <div className='min-w-0 flex-1 md:w-32 @min-[600px]/tracker:w-36 md:flex-none @min-[1080px]/tracker:w-[8.25rem]'>
            <label htmlFor='tracker-company-filter' className='sr-only'>
              按公司筛选
            </label>
            <CompanyPicker
              id='tracker-company-filter'
              value={filterCompany?.id ?? null}
              name={filterCompany?.name}
              onChange={setFilterCompany}
              allLabel='全部公司'
              feedbackPlacement='inline'
              inputClassName={
                isMobile
                  ? 'h-9 border-transparent bg-transparent shadow-none dark:bg-transparent [&>input]:pl-0'
                  : 'h-9 rounded-lg shadow-none'
              }
            />
          </div>
          <div className='ml-auto'>{actionTools}</div>
        </div>
        {!isMobile &&
          (effectiveViewMode === 'board' ? (
            <div className='ml-auto @min-[1080px]/tracker:ml-0'>
              <BoardNavigation board={board} />
            </div>
          ) : (
            <div className='order-2 ml-auto flex gap-1 @min-[705px]/tracker:order-none @min-[1190px]/tracker:ml-0'>
              {listTools}
            </div>
          ))}
      </div>
      <BatchActions selectableCount={visibleCount ?? 0} />
    </div>
  )
}
