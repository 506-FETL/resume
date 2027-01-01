import type { RefObject } from 'react'
import { useRef, useState } from 'react'
import { restoreDialogFocus } from '@/lib/a11y/dialog-focus'
import { Expand, ZoomIn, ZoomOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from '@/components/ui/dialog'
import StaticResumePaper from '@/modules/template/flows/components/resume/static-resume-paper'
import { useHistoryDialogMotion } from '../../../hooks/use-history-dialog-motion'

export default function PaperZoom({
  documentRef,
  title,
}: {
  documentRef: RefObject<HTMLDivElement | null>
  title: string
}) {
  const motion = useHistoryDialogMotion()
  const triggerRef = useRef<HTMLButtonElement>(null)

  const [actualSize, setActualSize] = useState(false)

  const [paper, setPaper] = useState<{
    width: number
    height: number
    pages: HTMLElement
  }>()

  function openPaper(open: boolean) {
    const pages = documentRef.current

    if (!open || !pages) return

    setActualSize(false)
    setPaper({ width: pages.offsetWidth, height: pages.offsetHeight, pages })
  }

  return (
    <Dialog onOpenChange={openPaper}>
      <DialogTrigger asChild>
        <button
          ref={triggerRef}
          type='button'
          aria-label='放大预览'
          className='history-open focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring focus-visible:outline-none'
        >
          <span className='history-expand grid size-8 place-items-center rounded-lg border bg-background text-foreground shadow-xs'>
            <Expand className='size-4' />
          </span>
        </button>
      </DialogTrigger>
      <DialogContent
        onCloseAutoFocus={(event) =>
          restoreDialogFocus(event, triggerRef.current)
        }
        className={`${motion.contentClassName} flex max-h-[94dvh] flex-col gap-3 p-3 sm:max-w-[min(90vw,834px)] sm:p-4`}
        overlayClassName={motion.overlayClassName}
      >
        <style>{motion.styles}</style>
        <div className='flex min-h-9 shrink-0 items-center gap-2 pr-10'>
          <DialogTitle className='min-w-0 flex-1 truncate text-base'>
            简历预览 · {title}
          </DialogTitle>
          <Button
            size='sm'
            variant='outline'
            className='min-[928px]:hidden'
            onClick={() => setActualSize((size) => !size)}
          >
            {actualSize ? <ZoomOut /> : <ZoomIn />}
            {actualSize ? '适应宽度' : '原尺寸'}
          </Button>
        </div>
        <DialogDescription className='sr-only'>
          按 Esc 关闭预览
        </DialogDescription>
        <div
          className='scrollbar-thin-subtle min-h-0 overflow-auto overscroll-contain p-0.5'
          tabIndex={0}
        >
          {paper && (
            <div style={{ width: actualSize ? paper.width : undefined }}>
              <StaticResumePaper paper={paper} />
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
