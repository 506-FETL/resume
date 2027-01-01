import type { RefObject } from 'react'
import { useState, useRef } from 'react'
import { Expand } from 'lucide-react'
import StaticResumePaper from '@/modules/template/flows/components/resume/static-resume-paper'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { restoreDialogFocus } from '@/lib/a11y/dialog-focus'

export default function Zoom({
  documentRef,
  title,
}: {
  documentRef: RefObject<HTMLDivElement | null>
  title: string
}) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const reduced = useReducedMotion()

  const [paper, setPaper] = useState<{
    width: number
    height: number
    pages: HTMLElement
  }>()

  function openPaper(open: boolean) {
    const pages = documentRef.current

    if (!open || !pages) return

    setPaper({ width: pages.offsetWidth, height: pages.offsetHeight, pages })
  }

  return (
    <Dialog onOpenChange={openPaper}>
      <DialogTrigger asChild>
        <Button
          ref={triggerRef}
          variant='ghost'
          className='group/zoom absolute inset-0 h-full w-full cursor-zoom-in items-start justify-end border-0 p-2 hover:bg-transparent focus-visible:ring-inset aria-expanded:bg-transparent dark:hover:bg-transparent'
          aria-label='放大访客预览'
        >
          <span
            style={reduced ? { transition: 'none' } : undefined}
            className='grid size-8 place-items-center rounded-lg border bg-background shadow-xs transition-opacity duration-(--ui-motion-fast) ease-(--ui-motion-enter-ease) group-focus-visible/zoom:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover/zoom:opacity-100'
          >
            <Expand className='size-4' />
          </span>
        </Button>
      </DialogTrigger>
      <DialogContent
        className='flex max-h-[94dvh] flex-col gap-3 p-4 sm:max-w-[min(90vw,838px)]'
        onCloseAutoFocus={(event) =>
          restoreDialogFocus(event, triggerRef.current)
        }
      >
        <DialogTitle className='truncate pr-8 text-base'>
          访客预览 · {title}
        </DialogTitle>
        <DialogDescription className='sr-only'>
          按 Esc 关闭预览
        </DialogDescription>
        <div
          className='min-h-0 overflow-auto overscroll-contain p-0.5'
          tabIndex={0}
        >
          {paper && <StaticResumePaper paper={paper} />}
        </div>
      </DialogContent>
    </Dialog>
  )
}
