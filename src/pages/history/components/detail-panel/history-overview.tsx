import type { ResumeHistoryVersionListItem } from '@/modules/resume/contracts/history'
import { Briefcase, Send, Bookmark } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useJobSummaries } from '../../hooks/use-job-summaries'
import MetricCard from './metric-card'

export default function HistoryVersionOverview({
  version,
}: {
  version: ResumeHistoryVersionListItem
}) {
  const { options, loading, error, retry } = useJobSummaries(
    version.company_id ?? null,
  )

  const job = options[0]?.label

  return (
    <>
      {version.description && (
        <p className='history-description'>{version.description}</p>
      )}
      {(version.milestone_name || !!version.tags?.length) && (
        <div className='history-bookmarks mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm wrap-anywhere text-muted-foreground'>
          {version.milestone_name && (
            <span className='inline-flex items-center gap-1.5 text-foreground'>
              <Bookmark
                className='size-3.5 shrink-0 fill-current'
                aria-hidden
              />
              {version.milestone_name}
            </span>
          )}
          {version.tags?.map((tag) => (
            <span key={tag}>#{tag}</span>
          ))}
        </div>
      )}
      {version.company_id && (
        <MetricCard
          label='关联岗位'
          icon={Briefcase}
          value={
            job ??
            (loading ? (
              <Skeleton className='h-4 w-24' />
            ) : error ? (
              <Button variant='link' size='sm' onClick={retry}>
                岗位加载失败，重试
              </Button>
            ) : (
              '岗位暂不可用'
            ))
          }
        />
      )}
      {version.submitted_at && (
        <MetricCard label='投递日期' icon={Send} value={version.submitted_at} />
      )}
    </>
  )
}
