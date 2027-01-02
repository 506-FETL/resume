import { optimizeLayout } from '@/modules/optimization/ui/workspace/layout'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { useEffect, useState } from 'react'
import { OptimizeHeaderSkeleton } from '@/app/page-skeletons/optimize'
import { WorkspaceIntro } from '@/app/workspace-intro'
import { PageTitle } from '@/components/layout/page-layout'
import { AnimatedContent } from '@/components/motion/animated-content'
import { Button } from '@/components/ui/button'
import useUserStore from '@/modules/identity/store'
import useAtsStore, { useAtsReport } from '../../store'
import { AnalysisActions } from './analysis-actions'
import { AnalysisDialog } from './analysis-dialog'
import { ResumeManager } from './resume-manager'

function Header() {
  const owner = useUserStore((s) => s.currentUser?.id)
  const selected = useAtsStore((s) => s.selectedResumeId)
  const startAnalysis = useAtsStore((s) => s.startAnalysis)
  const progress = useAtsStore((s) => s.analysisState)
  const { status } = progress

  const {
    report: currentAtsConfig,
    error: loadError,
    loading,
    retry: reloadCurrentReport,
  } = useAtsReport()

  const hasReport = !!currentAtsConfig
  const current = progress.resumeId === selected
  const analysisError = current && progress.error

  const retrySave = Boolean(
    analysisError &&
    owner &&
    progress.pending?.owner === owner &&
    progress.pending.payload.resume_id === selected,
  )

  const reduceMotion = useReducedMotion()

  const isOpen = useAtsStore((s) => s.analysisOpen)
  const setIsOpen = useAtsStore((s) => s.setAnalysisOpen)

  useEffect(() => () => setIsOpen(false), [setIsOpen])

  const [opener, setOpener] = useState<HTMLElement | null>(null)

  const hasAnalysis =
    current &&
    (status === 'complete'
      ? currentAtsConfig?.id === progress.reportId
      : status !== 'idle' || Boolean(analysisError))

  const isProcessing = status !== 'idle' && status !== 'complete'

  useEffect(() => {
    if (!isProcessing) return

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
    }

    window.addEventListener('beforeunload', handleBeforeUnload)

    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [isProcessing])

  function handleStartAnalysis() {
    setOpener(document.getElementById('optimize-start-analysis'))
    startAnalysis(retrySave ? 'save' : undefined)
  }

  function handleViewAnalysis() {
    setOpener(document.getElementById('optimize-view-analysis'))
    setIsOpen(true)
  }

  function closeAnalysis(viewReport = false) {
    if (viewReport) {
      const overview = document.getElementById('optimize-report')

      setOpener(document.getElementById('optimize-score-details') ?? overview)

      overview?.scrollIntoView({
        block: 'nearest',
        behavior: reduceMotion ? 'instant' : 'smooth',
      })
    } else if (isProcessing) {
      setOpener(document.getElementById('optimize-view-analysis'))
    }

    setIsOpen(false)
  }

  if (!selected && loading) return <OptimizeHeaderSkeleton />

  return (
    <div className='min-w-0'>
      <header className={optimizeLayout.header}>
        <PageTitle>简历优化</PageTitle>
        {selected && (
          <>
            <div className={optimizeLayout.picker}>
              <ResumeManager />
            </div>
            <div className='ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2 max-sm:contents'>
              <AnalysisActions
                hasAnalysis={hasAnalysis}
                retrySave={retrySave}
                hasReport={hasReport}
                isProcessing={isProcessing}
                onViewAnalysis={handleViewAnalysis}
                onStartAnalysis={handleStartAnalysis}
              />
            </div>
          </>
        )}
      </header>
      {!selected && !loading && (
        <div className='grid min-h-[60vh] items-center'>
          <WorkspaceIntro
            illustration='optimize'
            title={<h2 className='text-xl font-semibold'>想检查哪份简历？</h2>}
          >
            <ResumeManager />
          </WorkspaceIntro>
        </div>
      )}
      <AnimatedContent
        animationKey={
          isProcessing
            ? 'processing'
            : loadError
              ? 'load-error'
              : analysisError
                ? 'analysis-error'
                : 'idle'
        }
        className='empty:hidden'
      >
        {isProcessing ? (
          <p
            role='status'
            className={
              hasAnalysis
                ? 'sr-only'
                : 'mt-4 rounded-lg bg-muted px-4 py-3 text-sm'
            }
          >
            {hasAnalysis
              ? '正在检测这份简历。'
              : '请等另一份简历检测完成后再试。'}
          </p>
        ) : loadError || analysisError ? (
          <div
            role='alert'
            className='mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/25 bg-destructive/5 px-4 py-3 text-sm'
          >
            <p>
              {loadError ? '报告加载失败。' : analysisError}
              {hasReport && '已有报告仍可查看。'}
            </p>
            {loadError && (
              <Button
                size='sm'
                variant='outline'
                disabled={loading}
                onClick={() => {
                  reloadCurrentReport()
                }}
              >
                重新加载
              </Button>
            )}
          </div>
        ) : null}
      </AnimatedContent>
      <AnalysisDialog
        open={isOpen && hasAnalysis}
        retrySave={retrySave}
        onClose={closeAnalysis}
        onRetry={handleStartAnalysis}
        opener={opener}
      />
    </div>
  )
}

export default Header
