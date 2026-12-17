import { PanelsTopLeft } from 'lucide-react'
import type { RefObject } from 'react'
import { createDeferredComponent } from '@/components/deferred-content'
import { LoadingRegion, PaperSkeleton } from '@/components/loading-skeleton'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { TemplateGridSkeleton } from '../template-switch-gallery/skeleton'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'
import useResumeStore from '@/store/resume/form'
import { useTemplateCatalogEntry } from '../../hooks/use-template-catalog-entry'
import { useTemplateSwitchStore } from '../../template-switch/store'

const DialogBody = createDeferredComponent(
  () => import('./components/dialog-body'),
  '模板选择',
  <LoadingRegion
    label='正在加载模板选择'
    className='flex min-h-0 flex-1 flex-col overflow-hidden min-[560px]:flex-row'
  >
    <div className='shrink-0 overflow-hidden p-3 pt-14 max-[560px]:order-2 min-[560px]:w-[max(256px,46%)] min-[560px]:p-5 min-[560px]:pt-16'>
      <TemplateGridSkeleton />
    </div>
    <div className='min-h-0 min-w-0 flex-1 bg-muted/70 p-4 pt-12 [container-type:size] min-[560px]:pt-16 min-[560px]:pb-24'>
      <PaperSkeleton className='mx-auto max-w-[70.7cqh] rounded-lg border' />
    </div>
    <div className='order-3 h-16 shrink-0 border-t min-[560px]:hidden' />
  </LoadingRegion>,
)

export default function TemplateSwitchDialog({
  triggerRef,
  origin = 'toolbar',
}: {
  origin?: 'toolbar' | 'layout'
  triggerRef: RefObject<HTMLButtonElement | null>
}) {
  const open = useTemplateSwitchStore(
    (state) => state.open && state.origin === origin,
  )

  const close = useTemplateSwitchStore((state) => state.closeDialog)
  const reduceMotion = useReducedMotion()

  const templateId = useResumeStore(
    (state) => state.templateBinding?.templateId,
  )

  const current = useTemplateCatalogEntry(templateId)

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent
        data-editor-controls
        className='flex h-[94dvh] max-w-[calc(100%-1rem)] flex-col gap-0 overflow-hidden p-0 max-md:[&>button:last-child]:top-3 sm:max-w-[calc(100%-1rem)] md:h-[90dvh] md:max-w-[min(1400px,calc(100%-4rem))]'
        style={{
          animationDuration: `${reduceMotion ? 0 : open ? DURATION.base : DURATION.fast}s`,
          animationTimingFunction: `cubic-bezier(${(open ? EASE.out : EASE.in).join(',')})`,
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          triggerRef.current?.focus({ preventScroll: true })
        }}
      >
        <DialogHeader className='flex h-14 shrink-0 flex-row items-center gap-3 border-b px-4 pr-14 md:h-16 md:px-5 [@media(max-height:500px)]:h-12 md:pr-16'>
          <DialogTitle className='flex shrink-0 items-center gap-2 text-base font-semibold'>
            <PanelsTopLeft className='size-5 fill-amber-300/60' aria-hidden />
            更换模板
          </DialogTitle>
          <DialogDescription className='min-w-0 truncate border-l pl-3 text-xs sm:text-sm'>
            {current.item && <>当前使用 {current.item.name}</>}
            <span className='sr-only'>
              选择模板，预览当前简历，确认后应用。
            </span>
          </DialogDescription>
        </DialogHeader>
        <DialogBody />
      </DialogContent>
    </Dialog>
  )
}
