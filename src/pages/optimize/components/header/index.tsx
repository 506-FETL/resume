import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { useCallback, useEffect, useState } from 'react'
import { PageHeader } from '@/components/layout/page-layout'
import { AnimatedContent } from '@/components/motion/animated-content'
import { Button } from '@/components/ui/button'
import useAtsStore from '../../store'
import { AnalysisActions } from './analysis-actions'
import { AnalysisDialog } from './analysis-dialog'
import { ResumeManager } from './resume-manager'

function Header() {
  const selected = useAtsStore((s) => Boolean(s.selectedResumeId))
  const startAnalysis = useAtsStore((s) => s.startAnalysis)
  const status = useAtsStore((s) => s.analysisState.status)
  const loadError = useAtsStore((s) => s.loadError)
  const analysisError = useAtsStore((s) => s.analysisError)
  const hasReport = useAtsStore((s) => s.currentAtsConfig !== null)
  const reloadCurrentReport = useAtsStore((s) => s.reloadCurrentReport)
  const loading = useAtsStore((s) => s.loading)
  const reduceMotion = useReducedMotion()

  const [isOpen, setIsOpen] = useState(false)

  const hasAnalysis = useAtsStore(
    ({ analysisState, selectedResumeId }) =>
      analysisState.resumeId === selectedResumeId &&
      analysisState.status !== 'idle' &&
      Boolean(
        analysisState.reasoning ||
        analysisState.content ||
        Object.keys(analysisState.logs).length,
      ),
  )

  const isProcessing = status !== 'idle' && status !== 'complete'

  useEffect(() => {
    if (!isProcessing) return

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
    }

    window.addEventListener('beforeunload', handleBeforeUnload)

    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [isProcessing])

  const handleStartAnalysis = useCallback(() => {
    setIsOpen(true)

    startAnalysis({
      onComplete: () => {
        if (!reduceMotion)
          import('./utils').then(({ celebrate }) => celebrate()).catch(() => {})
      },
    })
  }, [startAnalysis, reduceMotion])

  const handleViewAnalysis = useCallback(() => {
    setIsOpen(true)
  }, [])

  return (
    <div className='min-w-0 max-sm:[&>header]:flex-col'>
      <div
        className={
          selected ? 'flex flex-wrap items-center justify-between gap-3' : ''
        }
      >
        <PageHeader title='简历优化' />
        <div
          className={
            selected
              ? 'flex max-w-full flex-wrap items-center gap-2'
              : 'flex min-h-[45vh] flex-col items-center justify-center gap-6'
          }
        >
          {!selected && (
            <h2 className='text-lg font-medium'>想检查哪份简历？</h2>
          )}
          <ResumeManager />
          {selected && (
            <AnalysisActions
              hasAnalysis={hasAnalysis}
              hasReport={hasReport}
              isProcessing={isProcessing}
              onViewAnalysis={handleViewAnalysis}
              onStartAnalysis={handleStartAnalysis}
            />
          )}
        </div>
      </div>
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
            className='mt-4 rounded-lg bg-muted px-4 py-3 text-sm'
          >
            {hasAnalysis
              ? '正在检测这份简历，可在“查看分析”中查看进度。'
              : '另一份简历正在检测，完成后可以开始新的检测。'}
          </p>
        ) : loadError || analysisError ? (
          <div
            role='alert'
            className='mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/25 bg-destructive/5 px-4 py-3 text-sm'
          >
            <p>
              {loadError
                ? '报告加载失败，请重试。'
                : '本次检测未完成，请重试。'}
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
      <AnalysisDialog open={isOpen} onOpenChange={setIsOpen} />
    </div>
  )
}

export default Header
