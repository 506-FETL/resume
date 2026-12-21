export const switchLayout = {
  body: 'grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto_auto] min-[560px]:grid-cols-[minmax(256px,46%)_minmax(0,1fr)] min-[560px]:grid-rows-[minmax(0,1fr)_auto]',
  gallery:
    'row-start-2 flex min-h-0 min-w-0 flex-col border-t min-[560px]:row-span-2 min-[560px]:row-start-1 min-[560px]:border-t-0 min-[560px]:border-r',
  preview:
    'row-start-1 flex min-h-0 min-w-0 flex-col bg-muted/70 min-[560px]:col-start-2',
  title:
    'flex h-11 shrink-0 items-center gap-2 px-3 text-sm md:h-16 md:px-5 [@media(max-height:500px)]:h-12',
  viewport:
    'min-h-0 flex-1 overflow-auto overscroll-contain px-3 pt-1 pb-3 [container-type:size] md:px-5 md:pb-5',
  footer:
    'flex items-center justify-end gap-2 border-t bg-background px-3 py-3 pb-[max(.75rem,env(safe-area-inset-bottom))] min-[560px]:col-start-2 md:px-5 md:py-4',
  filters:
    'flex shrink-0 items-center gap-2 px-3 py-2 md:h-16 md:px-5 [@media(max-height:500px)]:h-12',
  items:
    'min-h-0 overflow-auto overscroll-contain px-3 pt-1 pb-3 max-[560px]:flex max-[560px]:items-center max-[560px]:gap-3 min-[560px]:flex-1 md:px-5 md:pb-5',
  fit: 'max-w-[calc(70.7cqh_-_2px)]',
}
