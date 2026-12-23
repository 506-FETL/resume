import type { HistoryDetailPanelState } from './use-detail-panel-state'
import useHistoryStore from '../../store'
import HistoryDetailContent from './detail-content'
import { HistoryDetailSkeleton } from '@/app/page-skeletons/history'
import HistoryLoadError from '../shared/history-load-error'
import HistoryMotionContent from '../motion-content'
import './story.css'

interface HistoryDetailPanelProps {
  state: HistoryDetailPanelState
}

export default function HistoryDetailPanel({ state }: HistoryDetailPanelProps) {
  const currentResume = useHistoryStore((s) => s.currentResume)
  const currentResumeError = useHistoryStore((s) => s.currentResumeError)
  const currentResumeLoading = useHistoryStore((s) => s.currentResumeLoading)
  const { reloadCurrentResume } = useHistoryStore.getState()

  const waitingForCurrent = state.selectedEntry === 'current' && !currentResume

  const contentKey = waitingForCurrent
    ? currentResumeError
      ? 'error'
      : 'loading'
    : 'detail'

  return (
    <div className='history-view'>
      <HistoryMotionContent transitionKey={contentKey}>
        {waitingForCurrent ? (
          currentResumeError ? (
            <HistoryLoadError
              error={currentResumeError}
              retry={reloadCurrentResume}
              loading={currentResumeLoading}
            />
          ) : (
            <HistoryDetailSkeleton />
          )
        ) : (
          <HistoryDetailContent key={state.selectedEntry} state={state} />
        )}
      </HistoryMotionContent>
    </div>
  )
}

export { HistoryDetailPanel }
