import { ArrowUpRight, FileCheck2, GitBranch } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import useUserStore from '@/store/user'
import useCurrentResumeStore from '@/store/resume/current'
import { RESUME_BADGE_COLORS } from '@/features/resume-preview/badge'
import type { Resume } from '../../types'
import ResumeThumbnail from './resume-thumbnail'

export default function RecentResumeCard({ resume }: { resume: Resume }) {
  const navigate = useNavigate()
  const accountId = useUserStore((state) => state.currentUser?.id ?? null)

  const updatedAt = resume.updated_at || resume.created_at

  function openResume(check = false) {
    useCurrentResumeStore
      .getState()
      .setCurrentResume(resume.resume_id, resume.type)

    navigate(check ? '/resume/editor?check=1' : '/resume/editor')
  }

  return (
    <article className='grid min-w-0 grid-cols-[88px_minmax(0,1fr)] overflow-hidden rounded-lg border bg-card sm:grid-cols-[120px_minmax(0,1fr)]'>
      <div className='flex min-w-0 items-center justify-center bg-muted/25 px-2.5 py-3 sm:px-3.5'>
        <div className='relative aspect-[210/297] w-full overflow-hidden rounded-sm bg-white shadow-sm'>
          <ResumeThumbnail
            accountId={accountId}
            resumeId={resume.resume_id}
            updatedAt={updatedAt}
            templateBinding={resume.templateBinding}
          />
        </div>
      </div>
      <div className='flex min-w-0 flex-col gap-3 p-3 sm:p-4'>
        <div className='min-w-0'>
          {resume.parent_resume_id && (
            <Badge variant='outline' className={RESUME_BADGE_COLORS.variant}>
              <GitBranch aria-hidden />
              岗位版本
            </Badge>
          )}
          <h3 className='line-clamp-2 text-base leading-6 font-semibold [overflow-wrap:anywhere] sm:text-lg'>
            {resume.display_name || '未命名简历'}
          </h3>
          <p className='mt-1 text-xs text-muted-foreground'>
            {resume.isOffline ? '本地' : '云端'} ·{' '}
            {updatedAt ? (
              <time dateTime={updatedAt}>
                {new Date(updatedAt).toLocaleDateString('zh-CN')} 编辑
              </time>
            ) : (
              '更新时间未知'
            )}
          </p>
        </div>
        <div className='mt-auto flex flex-wrap items-center gap-x-1 gap-y-1.5'>
          <Button size='sm' onClick={() => openResume()}>
            继续编辑 <ArrowUpRight className='size-3.5' />
          </Button>
          <Button
            variant='ghost'
            size='sm'
            className='text-muted-foreground'
            onClick={() => openResume(true)}
          >
            <FileCheck2 className='size-3.5' /> 检查并导出
          </Button>
        </div>
      </div>
    </article>
  )
}
