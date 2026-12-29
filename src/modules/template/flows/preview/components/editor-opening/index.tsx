import type { ResumePreviewRequest } from '../../preview-types'
import { useLayoutEffect } from 'react'
import { Spinner } from '@/components/ui/spinner'
import { PaperSkeleton } from '@/components/loading-skeleton'
import useCurrentResumeStore from '@/modules/resume/store/current'
import { useResumePreviewStore } from '../../preview-cache'
import { PreviewContent } from '../resume-focus-preview'

export function EditorOpening({
  previewKey,
  request,
}: {
  previewKey: string
  request: ResumePreviewRequest
}) {
  const id = useCurrentResumeStore((state) => state.resumeId)
  const entry = useResumePreviewStore((state) => state.entries[previewKey])

  const acquire = useResumePreviewStore((state) => state.acquire)

  // 首次点击可能早于模板返回，复用卡片的正文，按简历原字体出图。
  useLayoutEffect(() => {
    if (id === request.resumeId) return acquire(request)
  }, [acquire, id, request])

  if (entry?.status !== 'ready' || entry.request.resumeId !== id)
    return (
      <PaperSkeleton className='mx-auto max-w-[794px] self-start shadow-sm' />
    )

  return (
    <>
      <div
        data-editor-opening
        className='relative mx-auto aspect-[210/297] w-full max-w-[794px] self-start overflow-hidden rounded-sm bg-white shadow-sm'
      >
        <PreviewContent entry={entry} />
      </div>
      <span
        aria-hidden
        className='pointer-events-none absolute bottom-6 left-1/2 z-10 inline-flex -translate-x-1/2 items-center gap-2 rounded-full bg-background/95 px-3 py-2 text-xs text-foreground shadow-sm ring-1 ring-border'
      >
        <Spinner className='size-3.5' />
        正在打开编辑器
      </span>
    </>
  )
}
