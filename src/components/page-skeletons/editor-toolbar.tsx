import { LoadingRegion } from '@/components/loading-skeleton'
import { Skeleton } from '@/components/ui/skeleton'

export const editorHeaderLayout =
  'relative grid w-full min-w-0 grid-cols-[2rem_minmax(0,1fr)_2rem] items-center sm:gap-1 sm:px-4'

export const editorToolbarContainer =
  '@container/editor-toolbar flex min-w-0 flex-1 justify-center'

export const editorToolbarLayout =
  'flex min-w-0 flex-nowrap items-center justify-center gap-x-0.5 gap-y-1 sm:gap-1.5'

export const editorToolbarGroup = 'flex items-center gap-1 sm:gap-2'

export const editorToolbarDivider =
  'mx-0.5 hidden h-5 sm:block @max-[46rem]/editor-toolbar:hidden'

function ToolSlot({
  width = 'w-[4.125rem]',
  className = '',
}: {
  width?: string
  className?: string
}) {
  return (
    <Skeleton
      className={`h-8 shrink-0 ${width} @max-[46rem]/editor-toolbar:size-9 @max-[17rem]/editor-toolbar:size-8 ${className}`}
    />
  )
}

export function EditorToolbarSkeleton() {
  return (
    <LoadingRegion label='正在加载简历工具栏' className={editorToolbarLayout}>
      <div className={editorToolbarGroup}>
        <ToolSlot />
        <ToolSlot className='hidden md:block' />
        <ToolSlot />
      </div>
      <div aria-hidden className={`${editorToolbarDivider} w-px bg-border`} />
      <div className={editorToolbarGroup}>
        <ToolSlot width='w-[5.875rem]' />
        <ToolSlot width='w-[5.875rem]' />
      </div>
      <ToolSlot width='w-[6.125rem]' />
      <ToolSlot width='w-22' />
      <ToolSlot />
    </LoadingRegion>
  )
}
