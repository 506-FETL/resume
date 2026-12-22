export const optimizeLayout = {
  summary: '@container min-w-0 rounded-xl border bg-card',
  grid: 'grid min-w-0 items-center gap-4 p-4 @min-[38rem]:grid-cols-[minmax(0,1fr)_11rem] @min-[38rem]:gap-6 @min-[38rem]:px-6 @min-[38rem]:py-5 @min-[52rem]:grid-cols-[minmax(0,1.5fr)_minmax(15rem,1fr)_11rem] @min-[64rem]:gap-9 @min-[64rem]:grid-cols-[minmax(0,1.45fr)_minmax(17rem,1fr)_13rem]',
  progress:
    'flex items-center justify-between gap-4 border-t pt-3 @min-[38rem]:flex-col @min-[38rem]:items-stretch @min-[38rem]:gap-4 @min-[38rem]:border-t-0 @min-[38rem]:border-l @min-[38rem]:pt-0 @min-[38rem]:pl-6 @min-[64rem]:pl-9',
  header: 'flex flex-wrap items-center gap-x-4 gap-y-3',
  picker:
    'order-3 w-full min-w-0 sm:order-none sm:w-fit sm:max-w-[45%] sm:border-l sm:pl-5',
  analysis: 'min-w-0 lg:grid lg:grid-cols-[minmax(0,55fr)_minmax(0,45fr)]',
  height: 'lg:h-[clamp(30rem,calc(100dvh-23.5rem),64rem)]',
}
