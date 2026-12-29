export const TRACKER_LAYOUT =
  'max-w-none gap-0 py-0 sm:py-0 [@media(max-height:500px)]:py-0'

export const TRACKER_HEADER =
  'flex h-24 min-w-0 shrink-0 items-center gap-2 @min-[43rem]/actions:gap-6 [@media(max-height:700px)]:h-[72px] [@media(max-height:500px)]:h-14'

export const TRACKER_ADD_BUTTON =
  'h-9 shrink-0 px-3 @min-[43rem]/actions:ml-1 @min-[43rem]/actions:px-3.5'

export const TRACKER_PANEL_INSET =
  'pl-4 @min-[25rem]/detail:pl-[23px] @min-[43rem]/detail:pl-[30px] @max-[44rem]/workspace:pl-0'

// 列宽和间距共用同一个值，打开详情后最后一列也能对齐看板边缘。
export const BOARD_COLUMN_GAP =
  'gap-(--board-gap) [--board-gap:var(--tracker-column-gap,12px)] @min-[880px]/board:[--board-gap:var(--tracker-column-gap,16px)]'

export const BOARD_COLUMN_WIDTH =
  'min-w-0 shrink-0 w-[calc((100%+var(--board-gap))/var(--board-columns)-var(--board-gap))] [--board-columns:1] @min-[420px]/board:[--board-columns:2] @min-[654px]/board:[--board-columns:3] @min-[880px]/board:[--board-columns:4] @min-[1110px]/board:[--board-columns:5] @min-[1380px]/board:[--board-columns:6] @min-[1620px]/board:[--board-columns:7] @min-[1860px]/board:[--board-columns:8]'
