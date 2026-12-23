import type { HistorySelection } from '../../types'
import type { ResumeHistoryVersionListItem } from '@/modules/resume/contracts/history'
import { Bookmark } from 'lucide-react'
import { formatDate } from '@/utils/date'
import { SOURCE_META } from '../../const'
import SelectionHighlight from './selection-highlight'

interface VersionCardProps {
  version: ResumeHistoryVersionListItem
  selected: boolean
  onSelectEntry: (target: HistorySelection) => void
}

export default function VersionCard({
  version,
  selected,
  onSelectEntry,
}: VersionCardProps) {
  const title =
    version.version_name?.trim() ||
    version.milestone_name?.trim() ||
    SOURCE_META[version.source_type].label

  return (
    <button
      type='button'
      className='history-stop'
      data-history-entry={version.id}
      aria-pressed={selected}
      title={title}
      onClick={() => onSelectEntry(version.id)}
    >
      {selected && <SelectionHighlight />}
      <span className='history-stop-date'>
        V{version.version_no}
        <time dateTime={version.created_at}>
          {formatDate(version.created_at, 'MM.DD')}
        </time>
        {version.milestone_name && (
          <Bookmark
            aria-label={`重点版本：${version.milestone_name}`}
            className='size-3 shrink-0 fill-current'
          />
        )}
      </span>
      <span className='truncate'>{title}</span>
    </button>
  )
}
