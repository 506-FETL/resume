import { Checkbox } from '@/components/ui/checkbox'
import { jobContextUrl } from '@/lib/job-context-url'
import { toast } from 'sonner'
import type { ResumeItem } from '@/store/resume-library/item'
import { Check, Cloud, HardDrive, Maximize2, PencilLine } from 'lucide-react'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { memo, useState, type CSSProperties } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Spinner } from '@/components/ui/spinner'
import { Button } from '@/components/ui/button'
import { DURATION } from '@/lib/motion'
import useResumeListStore from '@/store/resume-library'
import useShareStore from '@/store/share'
import useJdVariantStore from '@/store/jd-variant'
import useCurrentResumeStore from '@/store/resume/current'
import useUserStore from '@/store/user'
import DeleteResumeDialog from '../delete-resume-dialog'
import EditResumeDialog from '../edit-resume-dialog'
import TemplateBadge from '../template-badge'
import { VariantDetails } from './variant-details'
import ResumeFocusPreview from '@/features/resume-preview/components/resume-focus-preview'
import PreviewDialog from './preview-dialog'
import CardActions from './card-actions'
import './card.css'

interface ResumeCardProps {
  resume: ResumeItem
  selecting: boolean
  selected?: boolean
  selectionDisabled: boolean
  onSelect: (items: ResumeItem[], checked: boolean) => void
  onDeletedClose?: () => void
  onPrepareForJob?: () => Promise<void>
  preparedForJob?: boolean
  preparingForJob?: boolean
  prepareDisabled?: boolean
}

function ResumeCard({
  resume,
  selecting,
  selected,
  selectionDisabled,
  onSelect,
  onDeletedClose,
  onPrepareForJob,
  preparedForJob = false,
  preparingForJob = false,
  prepareDisabled = false,
}: ResumeCardProps) {
  const accountId = useUserStore((state) => state.currentUser?.id ?? null)

  const navigate = useNavigate()
  const [routeParams] = useSearchParams()

  // 首次打开前不挂载；关闭后让 Radix 完成退出和回焦。
  const [downloading, setDownloading] = useState(false)
  const [showEditDialog, setShowEditDialog] = useState<boolean>()
  const [showDeleteDialog, setShowDeleteDialog] = useState<boolean>()
  const [previewOpen, setPreviewOpen] = useState<boolean>()

  const shouldReduceMotion = useReducedMotion()
  const isVariant = Boolean(resume.parent_resume_id)
  const name = resume.display_name || '未命名简历'
  const StorageIcon = resume.isOffline ? HardDrive : Cloud
  const storage = resume.isOffline ? '本地' : '云端'

  const storageMark = (
    <span
      className='flex shrink-0 items-center text-muted-foreground/90'
      title={storage}
    >
      <StorageIcon className='size-3.5 @xs/card:size-4' aria-hidden />
      <span className='sr-only'>{storage}</span>
    </span>
  )

  const updatedAt = resume.updated_at || resume.created_at
  const date = new Date(updatedAt)

  const updatedLabel = date.toLocaleDateString('zh-CN', {
    year:
      date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
    month: 'long',
    day: 'numeric',
  })

  const request = {
    accountId,
    resumeId: resume.resume_id,
    updatedAt,
    templateBinding: resume.templateBinding,
  }

  const isGenerating = resume.derived_status === 'generating'

  const handleUpdateSuccess = (updates: {
    display_name: string
    description: string
    updated_at?: string
  }) => {
    useResumeListStore.getState().updateResume(resume.resume_id, updates)
  }

  const handleCardClick = async () => {
    const jobId = routeParams.get('jobId')

    try {
      if (jobId) {
        if (resume.isOffline) {
          toast.info('请先将这份简历同步到云端，再用于岗位准备')

          return
        }

        const { bindJobResume, useJobContextStore } =
          await import('@/lib/job-context')

        const context = await bindJobResume(jobId, resume.resume_id)

        if (useJobContextStore.getState().context?.id !== jobId) return

        useJobContextStore.getState().setContext(context)
      }

      useCurrentResumeStore
        .getState()
        .setCurrentResume(resume.resume_id, resume.type)

      navigate(
        jobId ? jobContextUrl('/resume/editor', jobId) : '/resume/editor',
      )
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '关联失败，请重试')
    }
  }

  const handleDeleteConfirm = () => {
    useResumeListStore.getState().deleteResume(resume.resume_id)
    setShowDeleteDialog(false)
  }

  const handleDeriveClick = () => {
    const task = useJdVariantStore.getState().tasks[resume.resume_id]

    if (
      task &&
      (task.phase === 'success' ||
        task.phase === 'error' ||
        task.phase === 'aborted')
    )
      useJdVariantStore.getState().clearTask(resume.resume_id)

    useResumeListStore.getState().openDeriveFor(resume.resume_id)
  }

  async function download() {
    setDownloading(true)

    try {
      const { downloadBackup } =
        await import('@/lib/offline-resume-manager/backup')

      await downloadBackup(resume.resume_id)
    } catch {
      toast.error('备份失败，请检查简历内容后重试。')
    } finally {
      setDownloading(false)
    }
  }

  const handleShareClick = () => {
    if (resume.isOffline) return

    useShareStore
      .getState()
      .openDialog(resume.resume_id, resume.display_name || '未命名简历')
  }

  return (
    <>
      <article
        data-resume-row={resume.resume_id}
        className='@container/card relative min-w-0'
      >
        {selecting && (
          <label className='absolute inset-0 z-10 cursor-pointer has-disabled:cursor-not-allowed'>
            <Checkbox
              checked={selected}
              disabled={selectionDisabled}
              aria-label={`选择${name}（${storage}）`}
              onCheckedChange={(checked) =>
                onSelect([resume], checked === true)
              }
              className='absolute top-2 left-2 size-5 cursor-pointer rounded-md border-foreground/30 bg-background shadow-sm ring-2 ring-background @xs/card:top-3 @xs/card:left-3 dark:bg-background'
            />
          </label>
        )}
        <div
          inert={selecting}
          className={
            selecting
              ? '[&_.resume-zoom]:hidden [&_.resume-edit-label]:hidden'
              : ''
          }
        >
          <div
            data-selected={selected}
            className='resume-cover resume-mat'
            data-kind={
              isVariant ? 'variant' : resume.isOffline ? 'local' : 'cloud'
            }
            data-motion={!shouldReduceMotion}
            style={
              {
                '--lift-time': `${DURATION.slow}s`,
                '--fade-time': `${DURATION.fast}s`,
              } as CSSProperties
            }
          >
            <button
              type='button'
              aria-label={`编辑${name}`}
              data-resume-edit-trigger={resume.resume_id}
              className='resume-edit absolute inset-0 cursor-pointer rounded-[inherit] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring'
              onClick={handleCardClick}
            />
            <div className='resume-paper pointer-events-none'>
              <ResumeFocusPreview
                key={`${accountId ?? 'offline'}:${resume.resume_id}:${updatedAt}`}
                {...request}
              />
            </div>
            <span
              className='resume-edit-label pointer-events-none absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-lg bg-neutral-900 px-3 py-2 text-xs font-medium whitespace-nowrap text-white shadow-md'
              aria-hidden
            >
              <PencilLine className='size-3.5' />
              继续编辑
            </span>
            <Button
              variant='outline'
              size='icon-sm'
              title='放大预览'
              aria-label={`放大预览${name}`}
              onClick={(event) => {
                event.currentTarget.focus({ preventScroll: true })
                setPreviewOpen(true)
              }}
              className='resume-zoom absolute top-2 right-2 bg-background shadow-sm @xs/card:top-3 @xs/card:right-3 dark:bg-background'
            >
              <Maximize2 className='size-3.5' />
            </Button>
          </div>
          <div className='mt-2 flex min-w-0 items-start gap-0.5 @xs/card:mt-3 @xs/card:gap-2'>
            <div className='flex min-w-0 flex-1 items-start gap-1.5'>
              <h2 className='min-w-0 text-sm leading-6 font-semibold tracking-tight @xs/card:text-base'>
                <button
                  type='button'
                  title={name}
                  className='line-clamp-2 cursor-pointer text-left text-balance underline-offset-4 [overflow-wrap:anywhere] hover:underline'
                  onClick={handleCardClick}
                >
                  {name}
                </button>
              </h2>
              <span className='mt-1 hidden @min-[16rem]/card:inline'>
                {storageMark}
              </span>
            </div>
            {!selecting && (
              <CardActions
                local={!!resume.isOffline}
                downloading={downloading}
                generating={isGenerating}
                onEdit={handleCardClick}
                onPreview={() => setPreviewOpen(true)}
                onDerive={handleDeriveClick}
                onShare={resume.isOffline ? download : handleShareClick}
                onInfo={() => setShowEditDialog(true)}
                onDelete={() => setShowDeleteDialog(true)}
              />
            )}
          </div>
          <div className='mt-0.5 flex min-w-0 items-center gap-1 text-xs leading-5 text-muted-foreground @xs/card:mt-1 @xs/card:gap-2 @xs/card:text-[13px]'>
            <span className='@min-[16rem]/card:hidden'>{storageMark}</span>
            <TemplateBadge binding={resume.templateBinding} />
            <span
              aria-hidden
              className='size-0.5 shrink-0 rounded-full bg-current opacity-70'
            />
            <time
              className='shrink-0 tabular-nums'
              dateTime={updatedAt}
              title={date.toLocaleString('zh-CN')}
            >
              <span className='sr-only @xs/card:not-sr-only'>
                {resume.updated_at ? '更新于' : '创建于'}{' '}
              </span>
              {updatedLabel}
            </time>
          </div>
          {resume.description && (
            <p className='mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere] @xs/card:text-[13px]'>
              {resume.description}
            </p>
          )}
          {(isVariant ||
            isGenerating ||
            resume.derived_status === 'failed') && (
            <VariantDetails resume={resume} onEdit={handleCardClick} />
          )}
          {onPrepareForJob && (
            <Button
              size='sm'
              variant={preparedForJob ? 'secondary' : 'outline'}
              disabled={prepareDisabled || preparedForJob}
              aria-busy={preparingForJob}
              onClick={onPrepareForJob}
              className='mt-3 h-9 max-w-full text-xs'
            >
              {preparingForJob ? (
                <Spinner aria-label='正在设置' />
              ) : preparedForJob ? (
                <Check />
              ) : null}
              {preparingForJob
                ? '正在设置…'
                : preparedForJob
                  ? '已用于此岗位'
                  : '设为准备简历'}
            </Button>
          )}
        </div>
      </article>
      {previewOpen !== undefined && (
        <PreviewDialog
          name={name}
          request={request}
          open={previewOpen}
          onOpenChange={setPreviewOpen}
          onEdit={handleCardClick}
        />
      )}

      {showEditDialog !== undefined && (
        <EditResumeDialog
          resume={resume}
          open={showEditDialog}
          onOpenChange={setShowEditDialog}
          onSuccess={handleUpdateSuccess}
        />
      )}
      {showDeleteDialog !== undefined && (
        <DeleteResumeDialog
          local={!!resume.isOffline}
          resumeName={resume.display_name || '未命名简历'}
          open={showDeleteDialog}
          onOpenChange={setShowDeleteDialog}
          onConfirm={handleDeleteConfirm}
          onDeletedClose={onDeletedClose}
        />
      )}
    </>
  )
}

export default memo(ResumeCard)
