import { formatDateTime } from '@/utils/date'
import useHistoryStore from '../../store'
import { getResumeTypeLabel } from '../../utils'

export default function CurrentOverview() {
  const current = useHistoryStore((s) => s.currentResume)

  if (!current) return null

  return (
    <div className='history-stamp mb-3'>
      <span>{getResumeTypeLabel(current.type)}</span>
      {current.updatedAt && (
        <time dateTime={current.updatedAt}>
          {formatDateTime(current.updatedAt)} 更新
        </time>
      )}
    </div>
  )
}
