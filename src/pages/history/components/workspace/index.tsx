import { backgroundFailure } from '@/lib/diagnostics'
import { useVersionSnapshot } from '../../hooks/use-version-snapshot'
import { loadComponent } from '@/lib/loading/load-component'
import { useEffect } from 'react'
import { createDeferredComponent } from '@/components/deferred-content'
import {
  HistoryPaperContext,
  useHistoryPaperCache,
} from '../shared/history-resume-preview/paper'
import { HistoryPreview } from '../shared/history-resume-preview/deferred'
import { HistoryDetailSkeleton } from '@/app/page-skeletons/history'
import useHistory from '../../store'
import { useHistoryDetailPanelState } from '../detail-panel/use-detail-panel-state'
import HistoryTimeline from '../timeline'

const HistoryDetailPanel = createDeferredComponent(
  loadComponent(() => import('../detail-panel'), 'HistoryDetailPanel'),
  '版本详情',
  <HistoryDetailSkeleton />,
  { wrapFallback: false },
)

interface HistoryWorkspaceProps {
  activeResumeId: string
}

export default function HistoryWorkspace({
  activeResumeId,
}: HistoryWorkspaceProps) {
  const paperCache = useHistoryPaperCache(activeResumeId)
  const detailPanelState = useHistoryDetailPanelState()

  const selected = detailPanelState.selectedEntry

  const { snapshot } = useVersionSnapshot(
    typeof selected === 'number' ? selected : null,
  )

  const currentBinding = useHistory().currentResume?.snapshot.templateBinding

  const binding =
    selected === 'current' ? currentBinding : snapshot?.templateBinding

  useEffect(() => {
    let active = true

    import('@/modules/resume/flows/preload-template')
      .then(({ preloadTemplate }) => {
        if (active && binding) preloadTemplate(binding)
      })
      .catch(backgroundFailure.script)

    return () => {
      active = false
    }
  }, [binding])

  useEffect(() => {
    HistoryDetailPanel.preload().catch(backgroundFailure.script)
    HistoryPreview.preload().catch(backgroundFailure.script)
  }, [])

  return (
    <div className='history-workspace scrollbar-thin-subtle'>
      <HistoryPaperContext value={paperCache}>
        <HistoryDetailPanel state={detailPanelState} />
      </HistoryPaperContext>
      <HistoryTimeline
        selectedEntry={detailPanelState.selectedEntry}
        onSelectEntry={detailPanelState.selectEntry}
      />
    </div>
  )
}

export { HistoryWorkspace }
