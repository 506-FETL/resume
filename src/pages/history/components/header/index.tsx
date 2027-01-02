import HistoryHeaderActions from './actions'
import HistoryResumeSelector from './resume-selector'
import HistoryHeaderSummary from './summary'

interface HistoryHeaderProps {
  activeResumeId: string | null
  hasOptions: boolean
}

export default function HistoryHeader({
  activeResumeId,
  hasOptions,
}: HistoryHeaderProps) {
  return (
    <header className='history-heading'>
      <div className='min-w-0 self-start'>
        <HistoryHeaderSummary />
      </div>
      {activeResumeId && (
        <div className='history-save'>
          <HistoryHeaderActions activeResumeId={activeResumeId} />
        </div>
      )}

      {(activeResumeId || hasOptions) && (
        <div className='history-picker'>
          <HistoryResumeSelector value={activeResumeId} />
        </div>
      )}
    </header>
  )
}
