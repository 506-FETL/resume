import { formatDateTime } from '@/utils/date'
import useHistory from '../../store'
import TemplateLabel from '../shared/template-label'

export default function CurrentOverview() {
  const current = useHistory().currentResume

  if (!current) return null

  return (
    <div className='history-stamp mb-3'>
      <TemplateLabel binding={current.snapshot.templateBinding} />
      {current.updatedAt && (
        <time dateTime={current.updatedAt}>
          {formatDateTime(current.updatedAt)} 更新
        </time>
      )}
    </div>
  )
}
