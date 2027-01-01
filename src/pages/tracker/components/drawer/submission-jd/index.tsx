import { useQuery } from '@tanstack/react-query'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'
import { submissionJdQuery } from '@/modules/tracker/store/submissions'
import AnimatedContent from '@/components/motion/animated-content'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { ContentSkeleton } from '@/components/loading-skeleton'
import useUserStore from '@/modules/identity/store'

type SubmissionJd = { jdText: string | null; jdUpdatedAt: string | null }

export function SubmissionJdContent({ jdText, jdUpdatedAt }: SubmissionJd) {
  return (
    <div className='space-y-2'>
      <p className='text-xs leading-relaxed text-muted-foreground'>
        {jdUpdatedAt
          ? `更新于 ${new Date(jdUpdatedAt).toLocaleString()}。`
          : '未记录 JD 更新时间。'}
      </p>
      <p className='whitespace-pre-wrap wrap-break-word text-sm'>
        {jdText || '没有保存 JD 原文'}
      </p>
    </div>
  )
}

export default function SubmissionJd({
  recordId,
  enabled,
  onRetry,
}: {
  recordId: string
  enabled: boolean
  onRetry: () => void
}) {
  const owner = useUserStore((s) => s.currentUser?.id ?? null)

  const {
    data,
    error: cause,
    refetch,
  } = useQuery({
    ...submissionJdQuery(owner, recordId),
    enabled: enabled && !!owner,
  })

  const error = cause ? getTrackerErrorMessage(cause) : null

  return (
    <AnimatedContent
      animationKey={error ? 'error' : data ? 'ready' : 'loading'}
      className='px-1 pb-1'
    >
      {error ? (
        <Alert variant='destructive'>
          <AlertTitle>JD 副本加载失败</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
          <Button
            variant='outline'
            size='sm'
            className='mt-2 w-fit'
            onClick={() => {
              onRetry()
              refetch()
            }}
          >
            重试
          </Button>
        </Alert>
      ) : data ? (
        <SubmissionJdContent {...data} />
      ) : (
        <ContentSkeleton label='正在加载 JD 副本' className='p-0' rows={2} />
      )}
    </AnimatedContent>
  )
}
