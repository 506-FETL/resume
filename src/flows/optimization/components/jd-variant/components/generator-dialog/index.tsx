import { GeneratorFooter } from './footer'
import { bindJobResume } from '@/flows/tracker/job-context'
import { useJobContextStore } from '@/store/tracker/job-context'
import type { RecentJd, StepInputProps } from '../steps/step-input'
import { AlertCircle } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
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
    generate,
    abort,
    reset,
    discardDraft,
  } = useJdVariantGenerator(parentResumeId)

  const [closingState, setClosingState] = useState<typeof currentState | null>(
    null,
  )

  const [discarding, setDiscarding] = useState(false)

  const state =
    open && !discarding ? currentState : (closingState ?? currentState)

  const shouldReduceMotion = useReducedMotion()

  const startGenerate = useCallback(() => {
    generate({ parentResumeId, jdText: jd })
  }, [generate, parentResumeId, jd])

  // 自动跳过 Step 1（来自 optimize 入口的预填）
  useEffect(() => {
    if (
      open &&
      skipInputStep &&
      !discarding &&
      !initialJdLoading &&
      !initialJdError &&
      currentState.phase === 'idle' &&
      initialJd.trim().length >= MIN_JD_CHARS
    ) {
      generate({ parentResumeId, jdText: initialJd })
    }
  }, [
    open,
    skipInputStep,
    discarding,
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
    if (!next && discarding) return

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
    !initialJdLoading && !initialJdError && jd.trim().length >= MIN_JD_CHARS

  const handleDiscardTask = async () => {
    if (discarding) return

    setClosingState(state)
    setDiscarding(true)

    try {
      await discardDraft()
      onOpenChange(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '丢弃失败，请重试')
    } finally {
      setDiscarding(false)
    }
  }

  const handleOpenResult = async () => {
    if (!state.draftResumeId || opening) return

    setOpening(true)

    try {
      if (jobId) {
        const original = useJobContextStore.getState().context

        if (original?.id !== jobId)
          throw new Error('岗位已切换，请返回原岗位确认。')

        const isCurrent = () =>
          useJobContextStore.getState().context === original

        const context = await bindJobResume(
          jobId,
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
      toast.error(error instanceof Error ? error.message : '关联失败，请重试')
    } finally {
      setOpening(false)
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
                    <AlertTitle>已取消生成</AlertTitle>
                    <AlertDescription>
                      {state.errorMessage ??
                        (state.draftResumeId
                          ? '已保留草稿，可以重新生成或丢弃。'
                          : '尚未创建草稿，可以重新生成。')}
                    </AlertDescription>
                  </Alert>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </ScrollArea>

        <ResponsiveDialogFooter
          aria-busy={discarding}
          className='shrink-0 gap-3 border-t bg-background px-4 py-4 sm:px-6'
        >
          <div className='flex w-full flex-wrap items-center justify-between gap-2'>
            <p className='text-xs text-muted-foreground'>
              {discarding
                ? '正在丢弃草稿，请稍候…'
                : state.phase === 'idle'
                  ? '另存为新简历，原稿不变'
                  : state.phase === 'parsing' || state.phase === 'rewriting'
                    ? '关闭此窗口后会继续生成'
                    : state.phase === 'success'
                      ? '新简历已保存，可继续编辑'
                      : '可重新生成或丢弃任务'}
            </p>
            <div className='ml-auto flex flex-wrap justify-end gap-2'>
              <GeneratorFooter
                state={state}
                canStart={canStart}
                startGenerate={startGenerate}
                abort={abort}
                handleOpenChange={handleOpenChange}
                discarding={discarding}
                handleDiscardTask={handleDiscardTask}
                opening={opening}
                handleOpenResult={handleOpenResult}
                jobId={jobId}
              />
            </div>
          </div>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}
