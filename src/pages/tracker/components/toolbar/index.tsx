import { CheckSquare, Plus, X } from 'lucide-react'
import { useIsMobile } from '@/hooks/viewport/use-mobile'
import { useShallow } from 'zustand/react/shallow'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import useTrackerStore from '../../store'
import BatchActions from '../batch-actions'
import { BoardNavigation } from './board-navigation'
import FilterMenu from './filter-menu'
import { JobScope } from './scope'
import SortMenu from './sort-menu'

export default function TrackerToolbar({
  visibleCount,
  board,
}: {
  visibleCount: number | null
  board: HTMLDivElement | null
}) {
  const { viewMode, selecting, busy, adding, archived } = useTrackerStore(
    useShallow((state) => ({
      viewMode: state.viewMode,
      selecting: state.isSelectMode,
      busy: !state.isInitialized && !state.error,
      adding: state.quickAdd,
      archived: state.showArchived,
    })),
  )

  const mobile = useIsMobile()
  const isBoard = !mobile && viewMode === 'board'

  return (
    <div
      className={cn(
        'shrink-0 [@media(max-height:570px)]:max-h-[calc(100%-6rem)] [@media(max-height:570px)]:overflow-y-auto [@media(max-height:570px)]:overscroll-contain',
        isBoard
          ? 'tracker-board-tools flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-2 pr-[var(--tracker-board-inset,0px)] @max-[460px]/tracker:gap-x-0'
          : 'max-md:mb-3 md:pr-6',
      )}
    >
      <span className='sr-only' role='status'>
        {busy
          ? '正在加载职位'
          : visibleCount === null
            ? '职位数量暂不可用'
            : `当前显示 ${visibleCount} 个职位`}
      </span>
      <div
        className={cn(
          'flex min-w-0 items-center gap-2',
          isBoard
            ? '@container/board-search w-full @min-[540px]/tracker:max-w-[195px] @min-[540px]/tracker:flex-1 @min-[780px]/tracker:max-w-[268px]'
            : 'mb-3',
        )}
      >
        <FilterMenu />
        {!isBoard && !archived && !mobile && (
          <Button
            variant='outline'
            size='icon'
            aria-label={adding ? '收起快记' : '快速新增职位'}
            aria-expanded={adding}
            aria-controls='tracker-quick-slot-list'
            disabled={selecting || busy}
            className='rounded-lg text-foreground/90'
            onClick={(event) => {
              event.currentTarget.focus({ preventScroll: true })

              const state = useTrackerStore.getState()

              if (adding) state.closeAddDrawer()
              else {
                document
                  .getElementById('tracker-quick-slot-list')
                  ?.parentElement?.parentElement?.scrollTo?.({ top: 0 })

                state.openQuickAdd(state.filterStatus ?? undefined)
              }
            }}
          >
            {adding ? <X /> : <Plus />}
          </Button>
        )}
      </div>
      <div
        className={cn(
          'flex min-w-0 items-center',
          isBoard ? 'contents' : 'min-h-[46px] gap-1 border-b',
        )}
      >
        {(isBoard || !selecting) && <JobScope board={isBoard} />}
        <div
          role='group'
          aria-label='职位工具'
          className={cn(
            'ml-auto flex shrink-0 items-center',
            isBoard
              ? 'max-w-full gap-1 @max-[460px]/tracker:gap-0 @max-[460px]/tracker:[&>span]:hidden @min-[1020px]/tracker:gap-2'
              : 'gap-0.5 text-muted-foreground',
            selecting &&
              isBoard &&
              '@max-[1040px]/tracker:w-full @max-[460px]/tracker:flex-wrap',
            selecting && !isBoard && 'w-full',
          )}
        >
          {!selecting && (
            <>
              <SortMenu board={isBoard} />
              <span className='h-4 w-px bg-border' aria-hidden />
              <Button
                id='tracker-batch-toggle'
                variant='ghost'
                aria-label='批量管理'
                className={
                  isBoard
                    ? 'gap-[7px] rounded-lg px-2.5 @max-[780px]/tracker:size-7 @max-[780px]/tracker:px-0'
                    : 'pr-0 pl-1.5 text-[13px]'
                }
                onClick={() => {
                  useTrackerStore.getState().enterSelectMode()

                  requestAnimationFrame(() => {
                    const control = document.getElementById(
                      visibleCount === 0
                        ? 'tracker-batch-exit'
                        : 'tracker-select-all',
                    )

                    control?.focus({ preventScroll: true })
                  })
                }}
              >
                {isBoard && <CheckSquare />}
                <span className={isBoard ? '@max-[780px]/tracker:hidden' : ''}>
                  多选
                </span>
              </Button>
            </>
          )}
          <BatchActions selectableCount={visibleCount} />
          {isBoard && (
            <>
              <span className='h-4 w-px bg-border' aria-hidden />
              <BoardNavigation board={board} />
            </>
          )}
        </div>
      </div>
    </div>
  )
}
