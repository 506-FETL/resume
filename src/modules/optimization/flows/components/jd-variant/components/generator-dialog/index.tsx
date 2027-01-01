import { GeneratorFooter } from './footer'
import { bindJobResume } from '@/modules/tracker/flows/job-context'
import { useJobContextStore } from '@/modules/tracker/store/job-context'
import type { RecentJd, StepInputProps } from '../steps/step-input'
import { AlertCircle } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { useEffect, useEffectEvent, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { workspaceQueryClient } from '@/lib/data/query-client'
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

  const { state, busy, generate, abort, reset } = useJdVariantGenerator(
    parentResumeId,
    taskJobId,
    initialJd,
  )

  const binding = useMutation(
    {
      mutationKey: ['bind-variant', open, jobId, state.draftResumeId],
      networkMode: 'always',
      mutationFn: (args: Parameters<typeof bindJobResume>) =>
        bindJobResume(...args),
    },
    workspaceQueryClient,
  )

  const shouldReduceMotion = useReducedMotion()

  const generationJd = state.submittedJd ?? jd

  // 只在打开且描述就绪时尝试生成，其他后台任务结束后等用户主动提交。
  const generateOnOpen = useEffectEvent(() => {
    if (
      skipInputStep &&
      !busy &&
      state.phase === 'idle' &&
      initialJd.trim().length >= MIN_JD_CHARS
    )
      generate(initialJd)
  })

  useEffect(() => {
    if (open && !initialJdLoading && !initialJdError) generateOnOpen()
  }, [open, initialJdLoading, initialJdError])

  useEffect(() => {
    if (open) setJd(initialJd)
  }, [initialJd, open])

  const handleOpenChange = (next: boolean) => {
    if (!next && (state.phase === 'parsing' || state.phase === 'rewriting'))
      toast.info('正在后台生成，可在“派生任务”查看进度')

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

  const handleOpenResult = (bindingJobId?: string) => {
    const draftId = state.draftResumeId

    if (!draftId) return

    const openDraft = () => {
      onOpenResume(draftId)
      handleOpenChange(false)
      reset()
    }

    if (!bindingJobId) return openDraft()

    const { context } = useJobContextStore.getState()

    if (context?.id !== bindingJobId) {
      toast.error('岗位已切换，请返回原岗位确认。')

      return
    }

    binding.mutate([bindingJobId, draftId, context.resumeId], {
      onSuccess(saved) {
        const current = useJobContextStore.getState()

        if (
          current.context?.id !== bindingJobId ||
          current.context.resumeId !== context.resumeId
        )
          return

        current.setContext(saved)
        toast.success('已设为这个岗位准备中的简历')
        openDraft()
      },
      onError(error) {
        toast.error(error instanceof Error ? error.message : '关联失败，请重试')
      },
    })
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
          startGenerate={() => generate(generationJd)}
          abort={abort}
          handleOpenChange={handleOpenChange}
          opening={binding.isPending}
          handleOpenResult={handleOpenResult}
          jobId={jobId}
          taskJobId={taskJobId}
          busy={busy}
        />
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}
