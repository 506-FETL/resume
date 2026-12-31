import { createDeferredComponent } from '@/components/deferred-content'
import { CreationChoicesSkeleton } from './components/choose-step/skeleton'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'
import { Plus, X } from 'lucide-react'
import type { ReactNode, RefObject } from 'react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import useMeasure from 'react-use-measure'
import { flushDraft, useCreationDraftStore } from './draft-store'
import type { CreationEntry, OnResumeCreated } from './types'

const CreationContent = createDeferredComponent(
  () => import('./components/creation-content'),
  '创建简历',
  ({ hasResumes }) => (
    <div className='flex max-h-[90dvh] w-[min(600px,calc(100vw-2rem))] flex-col gap-4 overflow-y-auto p-5'>
      <h2 className='pr-8 font-heading text-lg leading-none font-medium'>
        创建简历
      </h2>
      <CreationChoicesSkeleton hasResumes={hasResumes} />
    </div>
  ),
  { wrapFallback: false },
)

interface CreationProps {
  trigger?: ReactNode
  entry?: CreationEntry
  hasResumes?: boolean
  online?: boolean
  onCreated?: OnResumeCreated
  open?: boolean
  onOpenChange?: (open: boolean) => void
  hideTrigger?: boolean
  returnFocusRef?: RefObject<HTMLElement | null>
}

export default function CreateResumeCard(props: CreationProps) {
  const [mounted, setMounted] = useState(false)

  const unsaved = useCreationDraftStore(
    (state) => state.saving || !!state.saveError,
  )

  useEffect(() => {
    if (!unsaved) return

    const beforeUnload = (event: BeforeUnloadEvent) => {
      flushDraft()

      if (useCreationDraftStore.getState().draft.sourceText)
        event.preventDefault()
    }

    const saveOnHide = () => {
      if (document.hidden) flushDraft()
    }

    document.addEventListener('visibilitychange', saveOnHide)
    window.addEventListener('beforeunload', beforeUnload)

    return () => {
      document.removeEventListener('visibilitychange', saveOnHide)
      window.removeEventListener('beforeunload', beforeUnload)
      flushDraft()
    }
  }, [unsaved])

  // 外部入口关闭时仍需等待 Radix 完成退出和回焦，随后连同测量节点一起释放。
  if (props.hideTrigger && !props.open && !mounted) return null

  return <CreationDialog {...props} onMountedChange={setMounted} />
}

function CreationDialog({
  trigger,
  entry = 'choose',
  hasResumes = false,
  online,
  onCreated,
  open,
  onOpenChange,
  hideTrigger,
  returnFocusRef,
  onMountedChange,
}: CreationProps & { onMountedChange: (mounted: boolean) => void }) {
  const reduceMotion = useReducedMotion()
  const [measureRef, bounds, refreshBounds] = useMeasure({ offsetSize: true })
  const [localOpen, setLocalOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const isOpen = open ?? localOpen
  const setIsOpen = onOpenChange ?? setLocalOpen
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const panelHostRef = useRef<HTMLDivElement | null>(null)

  useLayoutEffect(() => {
    onMountedChange(true)
  }, [onMountedChange])

  useLayoutEffect(() => {
    if (!reduceMotion) return

    const dialog = panelHostRef.current?.parentElement
    const overlay = dialog?.previousElementSibling

    dialog?.getAnimations().forEach((animation) => animation.finish())

    if (overlay?.matches('[data-slot="dialog-overlay"]'))
      overlay.getAnimations().forEach((animation) => animation.finish())
  }, [isOpen, reduceMotion])

  function close(next: boolean) {
    if (creating) return

    setIsOpen(next)
  }

  return (
    <Dialog open={isOpen} onOpenChange={close}>
      {!hideTrigger &&
        (trigger ? (
          <DialogTrigger asChild ref={triggerRef}>
            {trigger}
          </DialogTrigger>
        ) : (
          <DialogTrigger asChild ref={triggerRef}>
            <Button
              variant='outline'
              type='button'
              className='h-full min-h-48 w-full flex-col gap-3 rounded-xl border-2 border-dashed bg-card p-6 transition-colors hover:border-primary/50 hover:bg-accent/40 motion-reduce:transition-none'
            >
              <Plus className='size-6' />
              创建简历
            </Button>
          </DialogTrigger>
        ))}
      <DialogContent
        showCloseButton={false}
        className='block overflow-hidden p-0 transition-none md:transition-[width,height] sm:max-w-none'
        style={{
          width: bounds.width || 'min(600px, calc(100vw - 2rem))',
          height: bounds.height || undefined,
          transitionDuration: `${reduceMotion ? 0 : DURATION.slow}s`,
          transitionTimingFunction: `cubic-bezier(${EASE.out.join(',')})`,
          animationDuration: `${reduceMotion ? 0 : DURATION.base}s`,
        }}
        onInteractOutside={(event) => {
          if (creating) event.preventDefault()
        }}
        onEscapeKeyDown={(event) => {
          if (creating) event.preventDefault()
        }}
        onCloseAutoFocus={(event) => {
          onMountedChange(false)

          const target = returnFocusRef?.current ?? triggerRef.current

          if (target?.isConnected) {
            event.preventDefault()
            target.focus({ preventScroll: true })
          }
        }}
      >
        <DialogTitle className='sr-only'>创建简历</DialogTitle>
        <DialogDescription className='sr-only'>
          选择创建方式，准备简历内容并选择模板。
        </DialogDescription>
        <div ref={panelHostRef} tabIndex={-1} className='outline-none'>
          <CreationContent
            isOpen={isOpen}
            entry={entry}
            hasResumes={hasResumes}
            setIsOpen={setIsOpen}
            online={online}
            onCreated={onCreated}
            creating={creating}
            setCreating={setCreating}
            panelHostRef={panelHostRef}
            measureRef={measureRef}
            refreshBounds={refreshBounds}
          />
        </div>
        <Button
          variant='ghost'
          size='icon-sm'
          className='absolute top-4 right-4'
          disabled={creating}
          onClick={() => close(false)}
          aria-label='关闭创建简历'
        >
          <X />
        </Button>
      </DialogContent>
    </Dialog>
  )
}
