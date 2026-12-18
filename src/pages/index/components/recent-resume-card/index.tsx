import { prepareEditor } from '@/routes/editor'
import { Cloud, FileCheck2, HardDrive, Pencil } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { formatRelativeTime } from '@/utils/date'
import { Badge } from '@/components/ui/badge'
import useUserStore from '@/store/user'
import useCurrentResumeStore from '@/store/resume/current'
import { RESUME_BADGE_COLORS } from '@/features/resume-preview/badge'
import type { Resume } from '../../types'
import ResumeThumbnail from './resume-thumbnail'

export default function RecentResumeCard({ resume }: { resume: Resume }) {
  const navigate = useNavigate()
  const reduced = useReducedMotion()
  const Storage = resume.isOffline ? HardDrive : Cloud
  const accountId = useUserStore((state) => state.currentUser?.id ?? null)

  const updatedAt = resume.updated_at || resume.created_at

  function openResume(check = false) {
    useCurrentResumeStore
      .getState()
      .setCurrentResume(resume.resume_id, resume.type)

    prepareEditor({
      accountId,
      resumeId: resume.resume_id,
      updatedAt,
      templateBinding: resume.templateBinding,
    })

    navigate(check ? '/resume/editor?check=1' : '/resume/editor')
  }

  const name = resume.display_name || '未命名简历'

  return (
    <article
      className='flex min-w-0 flex-col gap-3'
      data-reduced={reduced || undefined}
    >
      <div className='desk-mount'>
        <div className='desk-paper'>
          <ResumeThumbnail
            accountId={accountId}
            resumeId={resume.resume_id}
            updatedAt={updatedAt}
            templateBinding={resume.templateBinding}
          />
          <Button
            variant='ghost'
            className='absolute inset-0 h-full w-full rounded-none hover:bg-transparent focus-visible:ring-inset dark:hover:bg-transparent'
            aria-label={`编辑《${name}》`}
            onClick={() => openResume()}
          />
        </div>
      </div>
      <div className='flex min-w-0 flex-1 flex-col gap-3'>
        <div>
          <div className='flex flex-wrap items-center gap-x-2 gap-y-1'>
            <h2
              title={name}
              className='line-clamp-2 min-w-0 text-base leading-6 font-semibold tracking-tight [overflow-wrap:anywhere] @md/spread:text-xl'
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
              <time dateTime={updatedAt}>
                {formatRelativeTime(updatedAt)}编辑
              </time>
            ) : (
              '更新时间未知'
            )}
          </p>
        </div>
        <div className='mt-auto flex flex-wrap items-center gap-1'>
          <Button
            className='desk-edit text-[13px]'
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
            className='desk-export px-2 text-[13px] text-muted-foreground'
            variant='ghost'
            onClick={() => openResume(true)}
          >
            <FileCheck2 aria-hidden className='size-4' />
            <span>检查并导出</span>
          </Button>
        </div>
      </div>
    </article>
  )
}
