export const libraryLayout = {
  page: 'h-full min-h-0 gap-0 overflow-hidden pb-3 sm:pb-4',
  header:
    'space-y-4 sm:space-y-6 [@media(max-height:500px)]:max-h-[calc(100dvh-16rem)] [@media(max-height:500px)]:space-y-1 [@media(max-height:500px)]:overflow-y-auto [@media(max-height:500px)]:overscroll-contain',
  results:
    'resume-library-scroll relative min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain outline-none',
  empty: 'flex min-h-full flex-col',
  intro:
    'my-auto py-4 pb-[clamp(1rem,14dvh,10rem)] [@media(max-height:500px)]:py-2',
}
