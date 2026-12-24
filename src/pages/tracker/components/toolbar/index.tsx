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
          ? 'tracker-board-tools flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 border-b px-4 py-4 @max-[460px]/tracker:gap-x-0 @max-[360px]/tracker:px-2 @min-[840px]/tracker:px-7 @min-[1020px]/tracker:gap-x-5'
          : 'px-3 pt-3 @min-[355px]/tracker:px-[18px] md:pt-[22px]',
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
          'flex min-w-0 items-center gap-2.5',
          isBoard
            ? '@container/board-search w-full @min-[645px]/tracker:flex-1'
            : 'mb-4',
          isBoard &&
            (selecting
              ? '@min-[1120px]/tracker:max-w-[324px]'
              : '@min-[645px]/tracker:max-w-[242px] @min-[1020px]/tracker:max-w-[324px]'),
        )}
      >
        <FilterMenu />
        {!isBoard && !archived && !mobile && (
          <Button
            variant='outline'
            size='icon-lg'
            aria-label={adding ? '收起快记' : '快速新增职位'}
            aria-expanded={adding}
            aria-controls='tracker-quick-slot-list'
            disabled={selecting || busy}
            className='rounded-[10px] border-[#dcdeed] shadow-none aria-expanded:bg-indigo-500/10 aria-expanded:text-indigo-600 dark:border-input'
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
            {adding ? <X className='size-5' /> : <Plus className='size-5' />}
          </Button>
        )}
      </div>
      <div
        className={cn(
          'flex min-w-0 items-center',
          isBoard
            ? 'contents'
            : 'gap-1 border-b @min-[345px]/tracker:gap-3 @min-[370px]/tracker:gap-5',
        )}
      >
        {(isBoard || !selecting) && <JobScope board={isBoard} />}
        <div
          role='group'
          aria-label='职位工具'
          className={cn(
            'flex shrink-0 items-center text-foreground/75',
            isBoard
              ? 'ml-auto max-w-full flex-wrap gap-1 @max-[460px]/tracker:gap-0 @max-[460px]/tracker:[&>span]:hidden @min-[1020px]/tracker:gap-2'
              : 'gap-1',
            selecting && isBoard && '@max-[1120px]/tracker:w-full',
            selecting && !isBoard && 'min-h-[50px] w-full',
          )}
        >
          {!selecting && (
            <>
              <SortMenu board={isBoard} />
              <span className='h-3.5 w-px bg-border' aria-hidden />
              <Button
                id='tracker-batch-toggle'
                variant='ghost'
                aria-label='批量管理'
                className={
                  isBoard ? 'gap-2 rounded-lg px-2' : 'pr-0 pl-1.5 text-[13px]'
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
                <span className={isBoard ? '@max-[725px]/tracker:hidden' : ''}>
                  多选
                </span>
              </Button>
            </>
          )}
          <BatchActions selectableCount={visibleCount} />
          {isBoard && (
            <>
              <span className='h-3.5 w-px bg-border' aria-hidden />
              <BoardNavigation board={board} />
            </>
          )}
        </div>
      </div>
    </div>
  )
}
