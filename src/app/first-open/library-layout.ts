export const libraryFilters = [
  ['all', '全部'],
  ['roots', '原始简历'],
  ['variants', '岗位版本'],
] as const

export const libraryLayout = {
  page: 'h-full min-h-0 gap-0 overflow-hidden pb-3 sm:pb-4',
  header:
    'space-y-4 sm:space-y-6 [@media(max-height:500px)]:max-h-[calc(100dvh-16rem)] [@media(max-height:500px)]:space-y-1 [@media(max-height:500px)]:overflow-y-auto [@media(max-height:500px)]:overscroll-contain',
  top: 'shrink-0 space-y-4 sm:space-y-6 [@media(max-height:500px)]:space-y-1',
  filters:
    'flex min-w-0 flex-col gap-3 sm:flex-row-reverse sm:items-center sm:justify-between [@media(max-height:500px)]:gap-1',
  tools: 'flex min-w-0 items-center gap-2 sm:gap-3 sm:justify-end sm:flex-1',
  search: 'min-w-0 flex-1 sm:max-w-60 lg:max-w-68',
  select: 'shrink-0 cursor-pointer px-2.5 sm:px-3',
  results:
    'resume-library-scroll relative min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain outline-none',
  empty: 'flex min-h-full flex-col',
  intro:
    'my-auto py-4 pb-[clamp(1rem,14dvh,10rem)] [@media(max-height:500px)]:py-2',
}
