import { backgroundFailure } from '@/lib/diagnostics'
import type { Resume } from '../../types'
import { Cloud, FileCheck2, HardDrive, Pencil } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { createDeferredComponent } from '@/components/deferred-content'
import { PaperSkeleton } from '@/components/loading-skeleton'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { RESUME_BADGE_COLORS } from '@/modules/template/flows/preview/badge'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { loadComponent } from '@/lib/loading/load-component'
import { preloadComponent } from '@/lib/loading/preload-component'
import { loadEditor } from '@/routes/resume/editor/load'
import useCurrentResumeStore from '@/modules/resume/store/current'
import { formatRelativeTime } from '@/utils/date'

const editor = preloadComponent(
  loadComponent(() => import('@/routes/resume/editor/entry'), 'prepareEditor'),
)

const loadPreview = loadComponent(
  () =>
    import('@/modules/template/flows/preview/components/resume-focus-preview'),
  'default',
  'resume-focus-preview',
)

const placeholder = <PaperSkeleton label='正在加载简历预览' compact />

// 只有桌面纸页需要预览和编辑器的只读交接，手机列表不下载这两个模块。
const Preview = createDeferredComponent(
  () => {
    editor.load().catch(backgroundFailure.script)

    return loadPreview()
  },
  '简历预览',
  placeholder,
  {
    wrapFallback: false,
    revealOnLoad: true,
    errorClassName: 'bg-white text-neutral-700',
  },
)

interface RecentResumeCardProps {
  resume: Resume
  accountId: string | null
  mobile: boolean
  pending: boolean
}

export default function RecentResumeCard({
  resume,
  accountId,
  mobile,
  pending,
}: RecentResumeCardProps) {
  const navigate = useNavigate()
  const reduced = useReducedMotion()
  const Storage = resume.isOffline ? HardDrive : Cloud
  const name = resume.display_name || '未命名简历'
  const updatedAt = resume.updated_at || resume.created_at

  const request = {
    accountId,
    resumeId: resume.resume_id,
    updatedAt,
    templateBinding: resume.templateBinding,
  }

  function openResume(check = false) {
    useCurrentResumeStore
      .getState()
      .setCurrentResume(resume.resume_id, resume.type)

    if (!mobile && editor.ready) editor.ready(request)
    else loadEditor(resume.resume_id)

    navigate(check ? '/resume/editor?check=1' : '/resume/editor')
  }

  const details = (
    <div className='min-w-0'>
      <div className='flex flex-wrap items-center gap-x-1.5 gap-y-1 md:gap-x-2'>
        <h2
          title={name}
          className='line-clamp-2 min-w-0 text-[15px] leading-6 font-semibold tracking-tight [overflow-wrap:anywhere] md:text-base @md/recent:text-[17px] @md/spread:text-xl'
        >
          {name}
        </h2>
        <Badge
          variant='outline'
          className={
            RESUME_BADGE_COLORS[resume.isOffline ? 'local' : 'cloud'] +
            ' h-4.5 rounded-md px-1.5 text-[11px]'
          }
        >
          <Storage aria-hidden />
          {resume.isOffline ? '本地' : '云端'}
        </Badge>
        {resume.parent_resume_id && (
          <Badge variant='outline' className={RESUME_BADGE_COLORS.variant}>
            岗位版本
          </Badge>
        )}
      </div>
      <p className='mt-1 text-xs text-muted-foreground'>
        {updatedAt ? (
          <time dateTime={updatedAt}>{formatRelativeTime(updatedAt)}编辑</time>
        ) : (
          '更新时间未知'
        )}
      </p>
    </div>
  )

  const edit = (
    <Button
      variant='ghost'
      className='absolute inset-0 h-full w-full hover:bg-transparent md:rounded-none md:focus-visible:ring-inset dark:hover:bg-transparent'
      aria-label={`编辑《${name}》`}
      onClick={() => openResume()}
    />
  )

  const actions = (
    <div
      className={
        mobile
          ? 'flex shrink-0 items-center gap-0.5 @md/recent:gap-1'
          : 'mt-auto flex flex-wrap items-center gap-1'
      }
    >
      <Button
        className={
          mobile
            ? 'h-9 px-2 text-xs @md/recent:px-3 @md/recent:text-[13px]'
            : 'desk-edit text-[13px]'
        }
        size='sm'
        variant='outline'
        onClick={() => openResume()}
      >
        <Pencil aria-hidden className='size-3.5' />
        继续编辑
      </Button>
      <Button
        size='sm'
        title='检查并导出'
        className={
          mobile
            ? 'size-9 px-0 text-[13px] text-muted-foreground @md/recent:w-auto @md/recent:px-2'
            : 'desk-export px-2 text-[13px] text-muted-foreground'
        }
        variant='ghost'
        onClick={() => openResume(true)}
      >
        <FileCheck2 aria-hidden className='size-4' />
        <span className={mobile ? 'sr-only @md/recent:not-sr-only' : undefined}>
          检查并导出
        </span>
      </Button>
    </div>
  )

  if (mobile)
    return (
      <article className='recent-row'>
        <div className='relative flex min-w-0 flex-1 items-center gap-2.5 @md/recent:gap-4'>
          <span aria-hidden className='recent-icon' />
          {details}
          {edit}
        </div>
        {actions}
      </article>
    )

  return (
    <article
      className='flex min-w-0 flex-col gap-3'
      data-reduced={reduced || undefined}
    >
      <div className='desk-mount'>
        <div className='desk-paper'>
          {pending ? placeholder : <Preview {...request} thumbnail />}
          {edit}
        </div>
      </div>
      <div className='flex min-w-0 flex-1 flex-col gap-3'>
        {details}
        {actions}
      </div>
    </article>
  )
}
