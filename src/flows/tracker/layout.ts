export const TRACKER_LAYOUT =
  'max-w-none gap-0 py-0 sm:py-0 [@media(max-height:500px)]:py-0'

export const TRACKER_HEADER =
  'flex h-24 min-w-0 shrink-0 items-center gap-2 @min-[43rem]/actions:gap-6 [@media(max-height:700px)]:h-[72px] [@media(max-height:500px)]:h-14'

export const TRACKER_ADD_BUTTON =
  'h-9 shrink-0 px-3 @min-[43rem]/actions:ml-1 @min-[43rem]/actions:px-3.5'

export const TRACKER_PANEL_INSET =
  'pl-4 @min-[25rem]/detail:pl-[23px] @min-[43rem]/detail:pl-[30px] @max-[44rem]/workspace:pl-0'

// 按折叠栏、详情栏之外的可用宽度平分整列，加载占位与实际看板共用。
export const BOARD_COLUMN_GAP = 'gap-3 @min-[880px]/board:gap-4'

export const BOARD_COLUMN_WIDTH =
  'w-full min-w-0 shrink-0 @min-[420px]/board:w-[calc((100%-12px)/2)] @min-[654px]/board:w-[calc((100%-24px)/3)] @min-[880px]/board:w-[calc((100%-48px)/4)] @min-[1110px]/board:w-[calc((100%-64px)/5)] @min-[1380px]/board:w-[calc((100%-80px)/6)] @min-[1620px]/board:w-[calc((100%-96px)/7)] @min-[1860px]/board:w-[calc((100%-112px)/8)]'
