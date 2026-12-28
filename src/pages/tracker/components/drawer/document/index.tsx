import { createDeferredComponent } from '@/components/deferred-content'
import PreparationActions from './preparation-actions'
import { jobContextUrl } from '@/routes/tracker/job-context-url'
import type { ResumePreviewData } from '../types'
import dayjs from 'dayjs'
import { useInView } from 'motion/react'
import { Skeleton } from '@/components/ui/skeleton'
import { ArrowLeftRight, Ellipsis } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useShallow } from 'zustand/react/shallow'
import { Button } from '@/components/ui/button'
import { PaperSkeleton } from '@/components/loading-skeleton'
import { AnimatedContent } from '@/components/motion/animated-content'
import { Spinner } from '@/components/ui/spinner'
import ResourcePicker from '../resource-picker'
import {
  getTrackerResumeScope,
  useTrackerResumePreview,
} from '../../../lib/resume-resources'
import useTrackerStore from '../../../store'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'

const SharedResumePreview = createDeferredComponent<{
  data: ResumePreviewData
  compact?: boolean
}>(
  () => import('./bound-preview'),
  '简历预览',
  ({ compact }) =>
    compact ? (
      <Skeleton className='h-28' />
    ) : (
      <PaperSkeleton label='正在加载简历预览' className='mx-auto max-w-lg' />
    ),
  { wrapFallback: false },
)

export function ResumeSummary({ onPreview }: { onPreview: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const visible = useInView(ref, { once: true })

  return (
    <div ref={ref} className='hidden min-h-9 @min-[46rem]/detail:block'>
      {visible && <DrawerDocument onPreview={onPreview} />}
    </div>
  )
}

export default function DrawerDocument({
  onPreview,
}: {
  onPreview?: () => void
}) {
  const { jobId, resumeId } = useTrackerStore(
    useShallow((state) => ({
      jobId: state.selectedJob?.id ?? null,
      resumeId: state.selectedJob?.resume_id ?? null,
    })),
  )

  const navigate = useNavigate()
  const compact = Boolean(onPreview)

  const {
    scope,
    data: currentPreview,
    error: currentPreviewError,
    retry: retryPreview,
  } = useTrackerResumePreview(resumeId, true)

  useEffect(() => {
    if (resumeId) SharedResumePreview.preload().catch(() => {})
  }, [resumeId])

  const [binding, setBinding] = useState(false)
  const bindingVersionRef = useRef(0)

  useEffect(() => {
    setBinding(false)

    return () => {
      bindingVersionRef.current += 1
    }
  }, [jobId, scope])

  const handleResumeChange = async (value: string) => {
    if (!jobId || binding) return

    const version = ++bindingVersionRef.current

    setBinding(true)

    try {
      await useTrackerStore
        .getState()
        .saveJobFields(jobId, { resume_id: value }, { resume_id: resumeId })

      if (
        version === bindingVersionRef.current &&
        scope === getTrackerResumeScope()
      )
        toast.success('已绑定准备简历')
    } catch (error) {
      if (
        version === bindingVersionRef.current &&
        scope === getTrackerResumeScope()
      )
        toast.error('绑定简历失败', {
          description: getTrackerErrorMessage(error),
        })
    } finally {
      if (
        version === bindingVersionRef.current &&
        scope === getTrackerResumeScope()
      )
        setBinding(false)
    }
  }

  if (!jobId) return null

  return (
    <section className={compact ? 'min-w-0 space-y-2.5' : 'min-w-0 space-y-5'}>
      <header className='flex flex-wrap items-center justify-between gap-3'>
        <h3
          className={
            compact ? 'text-sm font-semibold' : 'text-base font-semibold'
          }
        >
          准备中的简历
        </h3>
        <div className='min-w-0'>
          <ResourcePicker
            id={onPreview ? 'tracker-summary-select' : 'tracker-resume-select'}
            compact={Boolean(onPreview && resumeId)}
            value={resumeId || ''}
            label={currentPreview?.display_name}
            triggerLabel={
              onPreview && resumeId ? (
                binding ? (
                  <Spinner aria-hidden />
                ) : (
                  <Ellipsis aria-hidden />
                )
              ) : (
                <>
                  {binding ? (
                    <Spinner aria-hidden />
                  ) : (
                    <ArrowLeftRight aria-hidden />
                  )}
                  <span aria-live='polite'>
                    {binding ? '正在更新' : resumeId ? '更换简历' : '选择简历'}
                  </span>
                </>
              )
            }
            disabled={binding}
            onChange={(option) => handleResumeChange(option.value)}
            emptyMessage={
              <div className='space-y-2'>
                <p>还没有可绑定的简历</p>
                <Button
                  variant='outline'
                  size='sm'
                  onClick={() => navigate(jobContextUrl('/resume', jobId))}
                >
                  前往我的简历
                </Button>
              </div>
            }
          />
        </div>
      </header>
      {!onPreview && (
        <div className='flex flex-wrap items-center justify-between gap-3'>
          {currentPreview?.display_name && (
            <p className='min-w-0 text-lg font-semibold wrap-anywhere'>
              {currentPreview.display_name}
            </p>
          )}
          <PreparationActions />
        </div>
      )}
      {resumeId && (
        <AnimatedContent
          animationKey={
            currentPreviewError ? 'error' : currentPreview ? 'ready' : 'loading'
          }
          className={
            compact
              ? 'min-w-0 overflow-hidden rounded-lg border bg-muted/80 bg-[repeating-linear-gradient(90deg,var(--border)_0_1px,transparent_1px_8px)] bg-size-[100%_6px] bg-repeat-x not-has-[[role=alert]]:h-28'
              : 'min-w-0 overflow-hidden rounded-xl bg-muted/60 bg-[radial-gradient(var(--border)_1px,transparent_1px)] bg-[size:12px_12px]'
          }
        >
          {currentPreviewError ? (
            <div
              role='alert'
              className='flex flex-col items-center gap-3 px-4 py-8 text-center text-sm text-muted-foreground'
            >
              <p className='break-words'>
                简历预览加载失败：{currentPreviewError}
              </p>
              <Button variant='outline' size='sm' onClick={retryPreview}>
                重试预览
              </Button>
            </div>
          ) : currentPreview ? (
            <SharedResumePreview data={currentPreview} compact={compact} />
          ) : onPreview ? (
            <Skeleton className='h-28' />
          ) : (
            <PaperSkeleton
              label='正在加载简历预览'
              className='mx-auto max-w-lg'
            />
          )}
        </AnimatedContent>
      )}
      {onPreview && currentPreview && (
        <>
          <div className='space-y-0.5'>
            <p className='text-[13px] font-medium wrap-anywhere'>
              {currentPreview.display_name || '未命名简历'}
            </p>
            {currentPreview.updated_at && (
              <p className='text-xs text-muted-foreground'>
                {dayjs(currentPreview.updated_at).format('M 月 D 日')} 编辑
              </p>
            )}
          </div>
          <PreparationActions onPreview={onPreview} />
        </>
      )}
    </section>
  )
}
