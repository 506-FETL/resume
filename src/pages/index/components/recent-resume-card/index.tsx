import { loadEditor } from '@/routes/load-editor'
import { Cloud, FileCheck2, HardDrive, Pencil } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { formatRelativeTime } from '@/utils/date'
import { Badge } from '@/components/ui/badge'
import useCurrentResumeStore from '@/store/resume/current'
import { RESUME_BADGE_COLORS } from '@/features/resume-preview/badge'
import type { Resume } from '../../types'

export default function RecentResumeCard({ resume }: { resume: Resume }) {
  const navigate = useNavigate()
  const Storage = resume.isOffline ? HardDrive : Cloud

  const updatedAt = resume.updated_at || resume.created_at

  function openResume(check = false) {
    useCurrentResumeStore
      .getState()
      .setCurrentResume(resume.resume_id, resume.type)

    loadEditor(resume.resume_id)
    navigate(check ? '/resume/editor?check=1' : '/resume/editor')
  }

  const name = resume.display_name || '未命名简历'

  return (
    <article className='recent-row'>
      <div className='relative flex min-w-0 flex-1 items-center gap-2.5 @md/recent:gap-4'>
        <span aria-hidden className='recent-icon' />
        <div className='min-w-0'>
          <div className='flex flex-wrap items-center gap-x-1.5 gap-y-1'>
            <h2
              title={name}
              className='line-clamp-2 min-w-0 text-[15px] leading-6 font-semibold tracking-tight [overflow-wrap:anywhere] @md/recent:text-[17px]'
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
        <Button
          variant='ghost'
          className='absolute inset-0 h-full w-full hover:bg-transparent dark:hover:bg-transparent'
          aria-label={`编辑《${name}》`}
          onClick={() => openResume()}
        />
      </div>
      <div className='flex shrink-0 items-center gap-0.5 @md/recent:gap-1'>
        <Button
          className='h-9 px-2 text-xs @md/recent:px-3 @md/recent:text-[13px]'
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
          className='size-9 px-0 text-[13px] text-muted-foreground @md/recent:w-auto @md/recent:px-2'
          variant='ghost'
          onClick={() => openResume(true)}
        >
          <FileCheck2 aria-hidden className='size-4' />
          <span className='sr-only @md/recent:not-sr-only'>检查并导出</span>
        </Button>
      </div>
    </article>
  )
}
