import type { ExperienceSourceKind } from '@/lib/experience-sources/types'
import { Skeleton } from '@/components/ui/skeleton'
import { ContentSkeleton } from '@/components/loading-skeleton'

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
        <Skeleton className='mx-auto aspect-[210/297] w-full max-w-[51rem] rounded-none bg-background' />
      </div>
    </div>
  )
}
