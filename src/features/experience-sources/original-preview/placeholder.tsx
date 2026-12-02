import type { ExperienceSourceKind } from '@/lib/experience-sources/types'
import { Skeleton } from '@/components/ui/skeleton'
import { ContentSkeleton } from '@/components/loading-skeleton'

export function OriginalPreviewPlaceholder({
  kind,
}: {
  kind?: ExperienceSourceKind | null
}) {
  if (
    !kind ||
    kind === 'text' ||
    kind === 'paste' ||
    kind === 'markdown' ||
    kind === 'file'
  )
    return <ContentSkeleton label='正在读取原文' className='px-0' rows={3} />

  const size = {
    pdf: 'aspect-[210/297]',
    docx: 'aspect-[210/297]',
    image: 'aspect-[4/3]',
    spreadsheet: 'h-80',
  }[kind]

  return (
    <Skeleton
      aria-hidden={false}
      role='status'
      aria-label='正在准备原件预览'
      className={`w-full ${size}`}
    />
  )
}
