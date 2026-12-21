export const authLayout = {
  mascot:
    'mx-auto h-28 max-w-full overflow-visible text-foreground [@media(max-height:740px)]:h-20 [@media(max-height:580px)]:h-14',
  heading: 'mb-6 text-center [@media(max-height:620px)]:mb-4',
  fields:
    'flex min-w-0 flex-col gap-5 [@media(max-height:620px)]:gap-3 [@media(max-height:620px)]:[&_[data-slot=field]]:gap-1.5',
  actions: 'gap-5 [@media(max-height:620px)]:gap-3',
  footer:
    'mt-5 text-center text-sm [@media(max-height:620px)]:mt-3 text-muted-foreground [&_a]:font-medium [&_a]:text-foreground [&_a]:underline-offset-4 [&_a:hover]:underline',
}
