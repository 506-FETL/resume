import type { HistorySelection } from '../../types'
import { formatDate } from '@/utils/date'
import useHistoryStore from '../../store'
import SelectionHighlight from './selection-highlight'

interface CurrentVersionCardProps {
  selected: boolean
  onSelectEntry: (target: HistorySelection) => void
}

export default function CurrentVersionCard({
  selected,
  onSelectEntry,
}: CurrentVersionCardProps) {
  const updatedAt = useHistoryStore((state) => state.currentResume?.updatedAt)

  return (
    <button
      type='button'
      className='history-stop'
      data-history-entry='current'
      aria-pressed={selected}
      onClick={() => onSelectEntry('current')}
    >
      {selected && <SelectionHighlight />}
      <span className='history-stop-date'>
        {updatedAt ? null : '编辑中'}
        {updatedAt && (
          <time dateTime={updatedAt}>{formatDate(updatedAt, 'MM.DD')}</time>
        )}
      </span>
      <span className='truncate'>当前版本</span>
    </button>
  )
}
