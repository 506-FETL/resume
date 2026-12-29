import type { useJobPreparation } from '../../hooks/use-job-preparation'
import { isVariantSource } from '@/modules/optimization/flows/components/jd-variant/hooks/use-generator'
import { prepareEditor } from '@/routes/resume/editor/entry'
import { Checkbox } from '@/components/ui/checkbox'
import { jobContextUrl } from '@/routes/tracker/job-context-url'
import { toast } from 'sonner'
import type { ResumeItem } from '@/modules/resume/library/store/items/item'
import { Check, Cloud, HardDrive, Maximize2, PencilLine } from 'lucide-react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { memo, useEffect, useState, type CSSProperties } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Spinner } from '@/components/ui/spinner'
import { Button } from '@/components/ui/button'
import { DURATION } from '@/lib/motion'
import useResumeListStore from '@/modules/resume/library/store'
import { downloadBackup } from '@/modules/resume/library/adapters/local-documents'
import useQuickShare from '@/modules/share/store/quick-dialog'
import useCurrentResumeStore from '@/modules/resume/store/current'
import useUserStore from '@/modules/identity/store'
import { deferDialog } from '@/components/deferred-dialog'
import { loadComponent } from '@/lib/loading/load-component'
import type { CardAction } from './dialogs'
import TemplateBadge from '../template-badge'
import { VariantDetails } from './variant-details'
import ResumeFocusPreview from '@/modules/template/flows/preview/components/resume-focus-preview'
import CardActions from './card-actions'
import './card.css'

const CardDialog = deferDialog(
  loadComponent(() => import('./dialogs'), 'default', 'library-dialogs'),
  '简历操作',
)

export interface EditAction {
  label: string
  run: () => void
}

interface ResumeCardProps {
  resume: ResumeItem
  selecting: boolean
  selected?: boolean
  selectionDisabled: boolean
  onSelect: (items: ResumeItem[], checked: boolean) => void
  onInfo: (resume: ResumeItem) => void
  onDeletedClose?: () => void
  job: ReturnType<typeof useJobPreparation>
}

function ResumeCard({
  resume,
  selecting,
  selected,
  selectionDisabled,
  onSelect,
  onInfo,
  onDeletedClose,
  job,
}: ResumeCardProps) {
  const accountId = useUserStore((state) => state.currentUser?.id ?? null)

  const navigate = useNavigate()
  const location = useLocation()
  const revision = useUserStore((state) => state.accountRevision)
  const preparedForJob = job.jobContext?.resumeId === resume.resume_id
  const preparingForJob = job.preparingResume === resume.resume_id

  // 首次打开前不挂载；关闭后让 Radix 完成退出和回焦。
  const [downloading, setDownloading] = useState(false)

  const [dialog, setDialog] = useState<{
    action: CardAction
    resume: ResumeItem
    generation: number
  }>()

  const [open, setOpen] = useState(false)

  // 列表可操作后再准备弹窗。所有卡片共享同一个加载结果。
  useEffect(() => CardDialog.preload(), [])

  function show(next: CardAction) {
    // 从点击开始固定删除依据，弹窗分包还在加载时列表也可能收到实时更新。
    setDialog({
      action: next,
      resume,
      generation: useResumeListStore.getState().libraryGeneration,
    })

    setOpen(true)
  }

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

  function openEditor(jobId?: string) {
    try {
      useCurrentResumeStore
        .getState()
        .setCurrentResume(resume.resume_id, resume.type)

      prepareEditor(request)

      navigate(
        jobId ? jobContextUrl('/resume/editor', jobId) : '/resume/editor',
      )
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : '简历打开失败，请重试',
      )
    }
  }

  const edit: EditAction = {
    label: '继续编辑',
    run: () => job.edit(resume, openEditor),
  }

  async function download() {
    setDownloading(true)

    try {
      await downloadBackup(resume.resume_id)
    } catch {
      toast.error('备份失败，请重试。')
    } finally {
      setDownloading(false)
    }
  }

  const handleShareClick = () => {
    if (resume.isOffline) return

    useQuickShare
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
              onClick={edit.run}
            />
            <div className='resume-paper pointer-events-none'>
              <ResumeFocusPreview
                thumbnail
                key={`${accountId ?? 'offline'}:${resume.resume_id}:${updatedAt}`}
                {...request}
              />
            </div>
            <span
              className='resume-edit-label pointer-events-none absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-lg bg-neutral-900 px-3 py-2 text-xs font-medium whitespace-nowrap text-white shadow-md'
              aria-hidden
            >
              <PencilLine className='size-3.5' />
              {edit.label}
            </span>
            <Button
              variant='outline'
              size='icon-sm'
              title='放大预览'
              aria-label={`放大预览${name}`}
              onClick={(event) => {
                event.currentTarget.focus({ preventScroll: true })
                show('放大预览')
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
                  onClick={edit.run}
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
                key={JSON.stringify([
                  location.key,
                  revision,
                  job.jobContext?.id,
                  job.jobContext?.resumeId,
                  resume.resume_id,
                  resume.isOffline,
                  updatedAt,
                ])}
                local={!!resume.isOffline}
                downloading={downloading}
                canDerive={isVariantSource(resume)}
                edit={edit}
                onPreview={() => show('放大预览')}
                onDerive={() => job.customize(resume.resume_id)}
                onShare={resume.isOffline ? download : handleShareClick}
                onInfo={() => onInfo(resume)}
                onDelete={() => show('删除简历')}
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
            <VariantDetails resume={resume} onEdit={edit.run} />
          )}
          {job.jobContext && !resume.isOffline && (
            <Button
              size='sm'
              variant={preparedForJob ? 'secondary' : 'outline'}
              disabled={!!job.preparingResume || preparedForJob}
              aria-busy={preparingForJob}
              onClick={() => job.prepareForJob(resume.resume_id)}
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
      {dialog && (
        <CardDialog
          open={open}
          loadingTitle={dialog.action}
          onClose={() => setOpen(false)}
        >
          {(Content) => (
            <Content
              action={dialog.action}
              generation={dialog.generation}
              resume={dialog.action === '删除简历' ? dialog.resume : resume}
              request={request}
              open={open}
              onOpenChange={setOpen}
              edit={edit}
              onDeletedClose={onDeletedClose}
            />
          )}
        </CardDialog>
      )}
    </>
  )
}

// 列表复用已加载卡片的弹窗入口和重试结果，空库无需另取弹窗加载器。
const LibraryCard = Object.assign(memo(ResumeCard), { Dialog: CardDialog })

export default LibraryCard
