import type { ReactNode } from 'react'
import WorkflowContent from '../workflow-content'
import type { JobDetailField } from '@/modules/tracker/contracts/reads'
import useTrackerStore from '../../../store'
import type { JobApplication } from '@/modules/tracker/contracts/jobs'

export default function JobDetailContent<K extends JobDetailField>({
  field,
  children,
}: {
  field: K
  children: (value: Exclude<JobApplication[K], undefined>) => ReactNode
}) {
  const id = useTrackerStore((state) => state.selectedJob?.id)
  const value = useTrackerStore((state) => state.selectedJob?.[field])

  if (!id) return null

  return (
    <WorkflowContent
      id={id}
      label={field === 'contacts' ? '联系人' : '岗位 JD'}
    >
      {value !== undefined &&
        children(value as Exclude<JobApplication[K], undefined>)}
    </WorkflowContent>
  )
}
