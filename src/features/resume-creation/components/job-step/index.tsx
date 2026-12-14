import { ContentSkeleton } from '@/components/loading-skeleton'
import { Button } from '@/components/ui/button'
import { jobContextUrl, useJobContextStore } from '@/lib/job-context'
import useResumeListStore from '@/store/resume-library'
import useUserStore from '@/store/user'
import { ArrowRight } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

export function CreationJob({ onClose }: { onClose: () => void }) {
  const user = useUserStore((state) => state.currentUser)
  const jobContext = useJobContextStore((state) => state.context)
  const navigate = useNavigate()
  const listLoading = useResumeListStore((s) => s.libraryOptionsLoading)
  const listError = useResumeListStore((s) => s.libraryOptionsError)
  const loadOptions = useResumeListStore((s) => s.loadLibraryOptions)
  const options = useResumeListStore((s) => s.libraryOptions)
  const accountId = useResumeListStore((s) => s.libraryAccountId)

  const resumes =
    accountId === (user?.id ?? null)
      ? options.filter((resume) => resume.derived_status !== 'generating')
      : []

  return (
    <div className='space-y-3'>
      {listLoading ? (
        <ContentSkeleton label='正在读取简历选项' rows={3} className='px-0' />
      ) : listError ? (
        <div role='alert' className='space-y-2 text-sm'>
          <p>简历列表暂时没有加载成功。</p>
          <Button variant='outline' onClick={() => loadOptions(true)}>
            重新加载
          </Button>
        </div>
      ) : (
        resumes.map((resume) => (
          <Button
            key={resume.resume_id}
            variant='outline'
            className='w-full justify-between'
            onClick={() => {
              if (jobContext && !jobContext.jdText?.trim()) {
                toast.info('请先在岗位中补充职位描述')

                return
              }

              useResumeListStore.getState().openDeriveFor(resume.resume_id)

              onClose()

              navigate(
                jobContext
                  ? jobContextUrl('/resume', jobContext.id)
                  : '/resume',
              )
            }}
          >
            <span className='truncate'>
              {resume.display_name || '未命名简历'}
            </span>
            <ArrowRight className='size-4 shrink-0' />
          </Button>
        ))
      )}
      {!listLoading && !listError && resumes.length === 0 && (
        <p className='text-sm'>没有可改写的简历，请返回选择其他创建方式。</p>
      )}
    </div>
  )
}
