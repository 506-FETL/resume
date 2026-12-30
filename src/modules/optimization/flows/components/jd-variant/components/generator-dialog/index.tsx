import { GeneratorFooter } from './footer'
import { bindJobResume } from '@/modules/tracker/flows/job-context'
import { useJobContextStore } from '@/modules/tracker/store/job-context'
import type { RecentJd, StepInputProps } from '../steps/step-input'
import { AlertCircle } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { useEffect, useState, useLayoutEffect, useRef } from 'react'
import { toast } from 'sonner'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from '@/components/ui/responsive-dialog'
import { ScrollArea } from '@/components/ui/scroll-area'
import { ContentSkeleton } from '@/components/loading-skeleton'
import { DURATION, EASE } from '@/lib/motion'
import { MIN_JD_CHARS } from '@/modules/optimization/domain/variant/limits'
import { useJdVariantGenerator } from '../../hooks/use-generator'
import { GeneratorStepIndicator } from '../generator-step-indicator'
import { StepInput } from '../steps/step-input'
import { StepParsing } from '../steps/step-parsing'
import { StepResult } from '../steps/step-result'
import { StepRewriting } from '../steps/step-rewriting'

export interface JdVariantDialogProps {
  open: boolean
  returnFocusTo?: HTMLElement | null
  onOpenChange: (next: boolean) => void
  sourceResume?: StepInputProps['sourceResume']
  parentResumeId: string
  onOpenResume: (draftId: string) => void
  recentJds: RecentJd[]
  jobId?: string
  taskJobId?: string
  initialJd?: string
  initialJdLoading?: boolean
  initialJdError?: string | null
  onRetryInitialJd?: () => void
  skipInputStep?: boolean
}

export function JdVariantDialog({
  open,
  returnFocusTo,
  onOpenChange,
  parentResumeId,
  sourceResume,
  onOpenResume,
  recentJds,
  jobId,
  taskJobId = jobId,
  initialJd = '',
  skipInputStep = false,
  initialJdLoading = false,
  initialJdError = null,
  onRetryInitialJd,
}: JdVariantDialogProps) {
  const [jd, setJd] = useState(initialJd)
  const [opening, setOpening] = useState(false)

  const {
    state: currentState,
    busy,
    generate,
    abort,
    reset,
  } = useJdVariantGenerator(parentResumeId, taskJobId, initialJd)

  const [closingState, setClosingState] = useState<typeof currentState | null>(
    null,
  )

  const visitRef = useRef<object | null>(null)

  useLayoutEffect(() => {
    if (!open) return

    visitRef.current = {}
    setOpening(false)

    return () => {
      visitRef.current = null
    }
  }, [open, parentResumeId, jobId, taskJobId, initialJd])

  const state = open ? currentState : (closingState ?? currentState)

  const shouldReduceMotion = useReducedMotion()

  const generationJd = state.submittedJd ?? jd

  function startGenerate() {
    generate({ parentResumeId, jdText: generationJd })
  }

  // 同一次打开遇到后台任务后，保留输入，等待用户明确提交。
  const autoStartConsumedRef = useRef(false)

  useEffect(() => {
    if (!open) {
      autoStartConsumedRef.current = false

      return
    }
    if (!skipInputStep || autoStartConsumedRef.current) return
    if (busy || currentState.phase !== 'idle') {
      autoStartConsumedRef.current = true

      return
    }

    if (
      !initialJdLoading &&
      !initialJdError &&
      initialJd.trim().length >= MIN_JD_CHARS
    ) {
      autoStartConsumedRef.current = true
      generate({ parentResumeId, jdText: initialJd })
    }
  }, [
    open,
    skipInputStep,
    busy,
    initialJdLoading,
    initialJdError,
    currentState.phase,
    initialJd,
    generate,
    parentResumeId,
  ])

  useEffect(() => {
    if (open && currentState.phase === 'idle') {
      setJd(initialJd)
    }
  }, [initialJd, open, currentState.phase])

  const handleOpenChange = (next: boolean) => {
    if (!next) setClosingState(state)

    if (!next && (state.phase === 'parsing' || state.phase === 'rewriting')) {
      toast.info('正在后台生成，可在“派生任务”查看进度')
    }
    if (!next && state.phase === 'idle') {
      reset()
    }

    onOpenChange(next)
  }

  const stepIndex =
    state.phase === 'idle'
      ? 1
      : state.phase === 'parsing'
        ? 2
        : state.phase === 'rewriting'
          ? 3
          : state.phase === 'success'
            ? 4
            : state.draftResumeId
              ? 3
              : 2

  const canStart =
    !busy &&
    (state.submittedJd !== undefined ||
      (!initialJdLoading && !initialJdError)) &&
    generationJd.trim().length >= MIN_JD_CHARS

  function currentVisit(visit: object) {
    return visitRef.current === visit
  }

  const handleOpenResult = async (bindingJobId?: string) => {
    const current = visitRef.current

    if (!state.draftResumeId || opening || !current) return

    setOpening(true)

    try {
      if (bindingJobId) {
        const original = useJobContextStore.getState().context

        if (original?.id !== bindingJobId)
          throw new Error('岗位已切换，请返回原岗位确认。')

        const isCurrent = () =>
          currentVisit(current) &&
          useJobContextStore.getState().context === original

        const context = await bindJobResume(
          bindingJobId,
          state.draftResumeId,
          isCurrent,
          original.resumeId,
        )

        if (!isCurrent()) return

        useJobContextStore.getState().setContext(context)
        toast.success('已设为这个岗位准备中的简历')
      }

      onOpenResume(state.draftResumeId)
      handleOpenChange(false)
      reset()
    } catch (error) {
      if (currentVisit(current))
        toast.error(error instanceof Error ? error.message : '关联失败，请重试')
    } finally {
      if (currentVisit(current)) setOpening(false)
    }
  }

  return (
    <ResponsiveDialog
      returnFocusTo={returnFocusTo}
      open={open}
      onOpenChange={handleOpenChange}
      contentClassName='h-[min(86dvh,36rem)] max-h-[calc(100dvh-2rem)] sm:max-w-[min(42rem,calc(100vw-3rem))] data-[swipe-axis=y]:[--drawer-content-height:86dvh] data-[swipe-axis=y]:[--drawer-content-max-height:90dvh]'
    >
      <ResponsiveDialogContent className='min-h-0 overflow-hidden'>
        <ResponsiveDialogHeader className='shrink-0 gap-4 border-b px-5 py-4 text-left sm:px-6 sm:py-5'>
          <ResponsiveDialogTitle className='text-base font-semibold sm:text-lg'>
            岗位定制
          </ResponsiveDialogTitle>
          <ResponsiveDialogDescription className='sr-only'>
            根据职位描述调整简历表述，并另存一份岗位版本。
          </ResponsiveDialogDescription>
          <GeneratorStepIndicator phase={state.phase} step={stepIndex} />
        </ResponsiveDialogHeader>

        <ScrollArea className='min-h-0 flex-1 overflow-hidden [&_[data-slot=scroll-area-viewport]]:overscroll-contain'>
          <div className='px-5 py-5 sm:px-6 sm:py-5'>
            <AnimatePresence mode='wait' initial={false}>
              <motion.div
                key={
                  state.phase === 'idle'
                    ? initialJdLoading
                      ? 'loading-jd'
                      : initialJdError
                        ? 'jd-error'
                        : state.phase
                    : state.phase
                }
                initial={{
                  opacity: 0,
                  transform: shouldReduceMotion ? 'none' : 'translateY(8px)',
                }}
                animate={{ opacity: 1, transform: 'translateY(0px)' }}
                exit={{
                  opacity: 0,
                  transform: shouldReduceMotion ? 'none' : 'translateY(-4px)',
                  transition: {
                    duration: shouldReduceMotion ? 0 : DURATION.fast,
                  },
                }}
                transition={{
                  duration: shouldReduceMotion ? 0 : DURATION.base,
                  ease: EASE.out,
                }}
              >
                {state.phase === 'idle' && initialJdLoading && (
                  <ContentSkeleton
                    label='正在加载职位描述'
                    className='min-h-48 px-0'
                  />
                )}
                {state.phase === 'idle' && initialJdError && (
                  <Alert variant='destructive'>
                    <AlertCircle aria-hidden />
                    <AlertTitle>职位描述加载失败</AlertTitle>
                    <AlertDescription>
                      {initialJdError}
                      <Button
                        type='button'
                        variant='outline'
                        size='sm'
                        onClick={onRetryInitialJd}
                      >
                        重新加载
                      </Button>
                    </AlertDescription>
                  </Alert>
                )}
                {state.phase === 'idle' &&
                  !initialJdLoading &&
                  !initialJdError && (
                    <StepInput
                      sourceResume={sourceResume}
                      value={jd}
                      onChange={setJd}
                      recentJds={recentJds}
                    />
                  )}
                {state.phase === 'parsing' && (
                  <StepParsing
                    reasoning={state.parseReasoning}
                    keywords={state.keywords}
                  />
                )}
                {state.phase === 'rewriting' && (
                  <StepRewriting
                    completedSections={state.completedSections}
                    changes={state.changes}
                    reasoning={state.rewriteReasoning}
                  />
                )}
                {state.phase === 'success' && state.draftResumeId && (
                  <StepResult
                    matchRate={state.matchRate}
                    changes={state.changes}
                  />
                )}
                {state.phase === 'error' && (
                  <Alert variant='destructive'>
                    <AlertCircle aria-hidden />
                    <AlertTitle>岗位版本生成失败</AlertTitle>
                    <AlertDescription>
                      {state.errorMessage ?? '生成失败，请稍后重试。'}
                    </AlertDescription>
                  </Alert>
                )}
                {state.phase === 'aborted' && (
                  <Alert>
                    <AlertCircle aria-hidden />
                    <AlertTitle>已取消生成，原简历不变</AlertTitle>
                  </Alert>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </ScrollArea>

        <GeneratorFooter
          state={state}
          canStart={canStart}
          startGenerate={startGenerate}
          abort={abort}
          handleOpenChange={handleOpenChange}
          opening={opening}
          handleOpenResult={handleOpenResult}
          jobId={jobId}
          taskJobId={taskJobId}
          busy={busy}
        />
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}
