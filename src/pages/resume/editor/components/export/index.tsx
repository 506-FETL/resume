import { useExportReadiness } from './use-export-readiness'
import type { ReactNode } from 'react'
import type { CheckFilter } from '../../store/checks'
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { createDeferredComponent } from '@/components/deferred-content'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { loadComponent } from '@/lib/loading/load-component'
import { restoreDialogFocus } from '@/lib/a11y/dialog-focus'
import { DURATION, EASE } from '@/lib/motion'
import useResumeStore from '@/modules/resume/store/form'
import useUserStore from '@/modules/identity/store'
import {
  ExportFooter,
  ExportNotes,
  ExportOptions,
  type ExportFormat,
} from './footer'
import { ExportSummarySkeleton } from './skeleton'
import { useResumeReviewStore } from '../../review-store'
import { useResumeCheckStore } from '../../store/checks'

interface ExportDialogProps {
  trigger: ReactNode
}

const ExportContent = createDeferredComponent(
  loadComponent(() => import('./components/dialog-content'), 'default'),
  '导出选项',
  ({ setOpen, format }) => (
    <ExportPlaceholder format={format} onBack={() => setOpen(false)} />
  ),
)

function ExportPlaceholder({
  onBack,
  format,
}: {
  onBack: () => void
  format: ExportFormat
}) {
  const ready = useExportReadiness()

  const initialized = useResumeStore(
    (s) => s.isInitialized && !!s.currentResumeId,
  )

  const reviewActive = useResumeReviewStore((s) => s.active)

  return (
    <>
      <div className='min-h-0 flex-1 space-y-3 overflow-y-auto'>
        <ExportSummarySkeleton />
        {initialized && !reviewActive && (
          <ExportNotes ready={ready} format={format} />
        )}
      </div>
      <ExportFooter format={format} onBack={onBack} />
    </>
  )
}

export default function ExportDialog({ trigger }: ExportDialogProps) {
  const initialized = useResumeStore((state) => state.isInitialized)
  const resumeId = useResumeStore((state) => state.currentResumeId)
  const name = useResumeStore((state) => state.basics.name)
  const ownerId = useUserStore((state) => state.currentUser?.id ?? null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [format, setFormat] = useState<ExportFormat>('pdf')
  const [contentMounted, setContentMounted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [clickFailure, setClickFailure] = useState<string | null>(null)
  const [searchParams, setSearchParams] = useSearchParams()

  const pendingCheckRef = useRef<{
    filter: CheckFilter
    issueId?: string
  } | null>(null)

  const reducedMotion = useReducedMotion()
  const identity = `${ownerId ?? 'guest'}:${resumeId}`

  useEffect(() => {
    if (searchParams.get('check') !== '1' || !initialized) return

    setFormat('pdf')
    setOpen(true)

    const next = new URLSearchParams(searchParams)

    next.delete('check')
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams, initialized])

  const changeOpen = (next: boolean) => {
    if (next) {
      setFormat('pdf')
      pendingCheckRef.current = null
      setClickFailure(null)
    }

    setOpen(next)
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild ref={triggerRef}>
        {trigger}
      </DialogTrigger>
      <DialogContent
        onOpenAutoFocus={() => setContentMounted(true)}
        style={{
          animationDuration: `${reducedMotion ? 0 : open ? DURATION.base : DURATION.fast}s`,
          animationTimingFunction: `cubic-bezier(${(open ? EASE.out : EASE.in).join(',')})`,
        }}
        className='flex max-h-[calc(100dvh-2rem)] flex-col gap-4 p-4 sm:max-w-lg sm:p-6'
        overlayClassName='resume-export-overlay'
        onCloseAutoFocus={(event) => {
          // 保留退出中的正文，实际卸载后再处理检查跳转。
          setContentMounted(false)

          const pendingCheck = pendingCheckRef.current

          pendingCheckRef.current = null

          if (!pendingCheck) {
            restoreDialogFocus(event, triggerRef.current)

            return
          }

          requestAnimationFrame(() => {
            const current = useResumeStore.getState()

            const currentOwner = useUserStore.getState().currentUser?.id ?? null

            if (
              `${currentOwner ?? 'guest'}:${current.currentResumeId}` !==
              identity
            )
              return

            useResumeCheckStore
              .getState()
              .requestChecks(pendingCheck.filter, pendingCheck.issueId)
          })
        }}
      >
        <style>{`.resume-export-overlay[data-state="open"]{animation-duration:${reducedMotion ? 0 : DURATION.base}s;animation-timing-function:cubic-bezier(${EASE.out.join(',')})}.resume-export-overlay[data-state="closed"]{animation-duration:${reducedMotion ? 0 : DURATION.fast}s;animation-timing-function:cubic-bezier(${EASE.in.join(',')})}`}</style>
        <DialogHeader className='shrink-0'>
          <DialogTitle>导出简历</DialogTitle>
          <DialogDescription className='sr-only'>
            查看当前简历的检查摘要，选择 PDF 或 Word 导出。
          </DialogDescription>
        </DialogHeader>
        <ExportOptions
          name={name}
          format={format}
          onChange={setFormat}
          disabled={!open || busy}
        />
        <ExportContent
          format={format}
          open={open}
          enabled={open || contentMounted}
          busy={busy}
          setBusy={setBusy}
          clickFailure={clickFailure}
          setClickFailure={setClickFailure}
          setOpen={setOpen}
          viewChecks={(filter, issueId) => {
            pendingCheckRef.current = { filter, issueId }
            setOpen(false)
          }}
        />
      </DialogContent>
    </Dialog>
  )
}
