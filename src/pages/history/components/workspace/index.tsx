import { historyComponent } from '../../utils/load-component'
import { History as HistoryIcon, RefreshCcw } from 'lucide-react'
import { useEffect } from 'react'
import { createDeferredComponent } from '@/components/deferred-content'
import {
  HistoryPaperContext,
  useHistoryPaperCache,
} from '../shared/history-resume-preview/paper'
import { HistoryPreview } from '../shared/history-resume-preview/deferred'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import {
  HistoryDetailSkeleton,
  HistoryWorkspaceSkeleton,
} from '@/components/page-skeletons/history'
import useHistoryStore from '../../store'
import { useHistoryDetailPanelState } from '../detail-panel/use-detail-panel-state'
import HistoryTimeline from '../timeline'

const HistoryDetailPanel = createDeferredComponent(
  historyComponent(() => import('../detail-panel'), 'HistoryDetailPanel'),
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

  const error = useHistoryStore((s) => s.error)
  const resumeId = useHistoryStore((s) => s.resumeId)
  const reload = useHistoryStore((s) => s.reload)
  const detailRequested = resumeId === activeResumeId

  const selected = detailPanelState.selectedEntry

  const binding = useHistoryStore((s) => {
    if (!detailRequested || s.resumeId !== activeResumeId) return undefined

    return selected === 'current'
      ? s.currentResume?.snapshot.templateBinding
      : typeof selected === 'number'
        ? s.snapshotCache[selected]?.templateBinding
        : undefined
  })

  useEffect(() => {
    if (!detailRequested || error) return

    let active = true

    import('@/store/resume/slices/document/template')
      .then(({ preloadTemplate }) => {
        if (active && binding) preloadTemplate(binding)
      })
      .catch(() => undefined)

    return () => {
      active = false
    }
  }, [binding, detailRequested, error])

  useEffect(() => {
    if (detailRequested && !error) {
      HistoryDetailPanel.preload().catch(() => undefined)
      HistoryPreview.preload().catch(() => undefined)

      const selected = detailPanelState.selectedEntry

      if (typeof selected === 'number') {
        const { loadVersionSnapshot, snapshotErrors } =
          useHistoryStore.getState()

        if (!snapshotErrors[selected]) loadVersionSnapshot(selected)
      }
    }
  }, [detailRequested, detailPanelState.selectedEntry, error])

  if (error) {
    return (
      <Empty className='min-h-0 flex-1 overflow-y-auto justify-center-safe px-4'>
        <EmptyHeader>
          <EmptyMedia variant='icon'>
            <HistoryIcon />
          </EmptyMedia>
          <EmptyTitle>版本记录暂时不可用</EmptyTitle>
          <EmptyDescription>{error}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button variant='outline' onClick={reload}>
            <RefreshCcw data-icon='inline-start' />
            重试
          </Button>
        </EmptyContent>
      </Empty>
    )
  }

  if (!detailRequested) return <HistoryWorkspaceSkeleton />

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
