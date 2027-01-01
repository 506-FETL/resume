import type { ReactNode } from 'react'
import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ContentSkeleton } from '@/components/loading-skeleton'
import { Button } from '@/components/ui/button'
import useTrackerStore from '../../../store'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'

export default function WorkflowContent({
  id,
  label,
  children,
}: {
  id: string
  label: string
  children: ReactNode
}) {
  const loaded = useTrackerStore(
    (state) =>
      state.selectedJob?.id === id &&
      state.selectedJob.workflowLoaded !== false,
  )

  const { jobDetailQuery, acceptJobDetail } = useTrackerStore.getState()
  const query = useQuery({ ...jobDetailQuery(id), enabled: !loaded })

  useEffect(() => {
    if (!loaded && query.data && !query.isFetching && !query.error)
      acceptJobDetail(query.data)
  }, [loaded, query.data, query.isFetching, query.error, acceptJobDetail])

  if (loaded) return children
  if (query.error)
    return (
      <div className='flex items-center gap-2' role='alert'>
        <span className='text-sm'>{getTrackerErrorMessage(query.error)}</span>
        <Button size='sm' variant='outline' onClick={() => query.refetch()}>
          重试
        </Button>
      </div>
    )

  return <ContentSkeleton label={`正在读取${label}`} rows={2} />
}
