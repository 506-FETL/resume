import type { ExperienceSourceKind } from '@/modules/experience/contracts/types'
import { Skeleton } from '@/components/ui/skeleton'
import { ContentSkeleton, PaperSkeleton } from '@/components/loading-skeleton'

export const sourceHeadingLayout =
  'relative flex min-h-11 shrink-0 items-center gap-1 pl-10 sm:gap-3 sm:pl-12'

export const sourcePreviewLayout =
  '[&_[data-continuous-reader]]:h-full min-h-0 min-w-0 flex-1 overflow-auto overscroll-contain rounded-xl border bg-muted/40'

export function SourceDetailSkeleton({
  kind,
}: {
  kind?: ExperienceSourceKind | null
}) {
  return (
    <>
      <div className={sourceHeadingLayout}>
        <Skeleton className='h-6 w-1/2' />
        <Skeleton className='ml-auto h-9 w-24 @max-[720px]/workspace:w-9' />
      </div>
      <div className={sourcePreviewLayout}>
        <OriginalPreviewPlaceholder kind={kind} />
      </div>
    </>
  )
}

export function OriginalPreviewPlaceholder({
  kind,
}: {
  kind?: ExperienceSourceKind | null
}) {
  if (kind === 'image' || kind === 'spreadsheet')
    return (
      <Skeleton
        aria-hidden={false}
        role='status'
        aria-label='正在准备原件预览'
        className={kind === 'image' ? 'aspect-[4/3] w-full' : 'h-80 w-full'}
      />
    )
  if (kind === 'text' || kind === 'paste' || kind === 'markdown')
    return (
      <ContentSkeleton
        label='正在读取原文'
        className='mx-auto max-w-3xl px-5'
        rows={3}
      />
    )

  return (
    <div
      role='status'
      aria-label='正在准备原件预览'
      className='min-h-0 h-full overflow-hidden bg-muted/60'
    >
      <div className='flex h-11 items-center justify-between border-b bg-background px-4'>
        <Skeleton className='h-6 w-16' />
        <Skeleton className='h-6 w-36' />
      </div>
      <div className='p-[10px] sm:p-5'>
        <PaperSkeleton className='mx-auto max-w-[51rem]' />
      </div>
    </div>
  )
}
