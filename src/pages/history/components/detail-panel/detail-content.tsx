import type { HistoryDetailPanelState } from './use-detail-panel-state'
import type { ResumeDocumentState } from '@/modules/template/ui/pagination/types'
import { useEffect, useState } from 'react'
import { PaperSkeleton } from '@/components/loading-skeleton'
import DepartingPaper from './departing-paper'
import useHistoryStore from '../../store'
import { HistoryPreview } from '../shared/history-resume-preview/deferred'
import VersionPdfExportButton from '../version-pdf-export'
import { getVersionTitle } from '../../utils/versions'
import PaperZoom from './paper-zoom'
import DetailHeader from './detail-header'
import HistoryLoadError from '../shared/history-load-error'

interface HistoryDetailContentProps {
  state: HistoryDetailPanelState
}

export default function HistoryDetailContent({
  state,
}: HistoryDetailContentProps) {
  const { documentRef } = state

  const [documentState, setDocumentState] =
    useState<ResumeDocumentState | null>(null)

  const empty = useHistoryStore(
    (s) => s.versionTotal === 0 && s.versionSummaryReady,
  )

  const currentResume = useHistoryStore((state) => state.currentResume)

  const snapshotGeneration = useHistoryStore(
    (state) => state.snapshotGeneration,
  )

  const loadVersionSnapshot = useHistoryStore(
    (state) => state.loadVersionSnapshot,
  )

  const isCurrent = state.selectedEntry === 'current'

  const selectedVersionId = isCurrent
    ? null
    : (state.selectedVersion?.id ?? null)

  // 缓存命中时同步读取，避免先渲染空状态再通过 effect 重建预览。
  const versionSnapshot = useHistoryStore((state) =>
    selectedVersionId === null
      ? null
      : (state.snapshotCache[selectedVersionId] ?? null),
  )

  const snapshotError = useHistoryStore((state) =>
    selectedVersionId === null
      ? null
      : (state.snapshotErrors[selectedVersionId] ?? null),
  )

  useEffect(() => {
    if (selectedVersionId !== null && !versionSnapshot && !snapshotError)
      loadVersionSnapshot(selectedVersionId)
  }, [
    selectedVersionId,
    versionSnapshot,
    snapshotError,
    loadVersionSnapshot,
    snapshotGeneration,
  ])

  const resumeSnapshot = isCurrent
    ? (currentResume?.snapshot ?? null)
    : versionSnapshot

  if (isCurrent ? !currentResume : !state.selectedVersion) {
    return null
  }

  const failed = Boolean(snapshotError || documentState?.error)

  return (
    <div
      className='history-stage'
      data-direction={state.direction}
      data-current={isCurrent || undefined}
      data-empty={empty || undefined}
    >
      <div className='history-story scrollbar-thin-subtle @container/story'>
        <div className='history-caption'>
          <DetailHeader state={state} />
        </div>
      </div>
      <div className='history-folio' role='region' aria-label='简历预览'>
        <div className='history-paper' data-failed={failed || undefined}>
          {state.direction && (
            <DepartingPaper departingRef={state.departingRef} />
          )}
          <div className={failed ? undefined : 'history-paper-face'}>
            <div
              className='history-paper-render'
              key={
                resumeSnapshot ? 'ready' : snapshotError ? 'error' : 'loading'
              }
            >
              {resumeSnapshot ? (
                <HistoryPreview
                  documentRef={documentRef}
                  onDocumentStateChange={setDocumentState}
                  snapshot={resumeSnapshot}
                  projectionReferenceDate={
                    isCurrent
                      ? undefined
                      : state.selectedVersion?.projection_reference_date
                  }
                />
              ) : snapshotError ? (
                <HistoryLoadError
                  error={snapshotError}
                  retry={() => {
                    if (selectedVersionId !== null)
                      loadVersionSnapshot(selectedVersionId)
                  }}
                />
              ) : (
                <PaperSkeleton
                  label='正在加载版本预览'
                  className='mx-auto max-w-[794px] shadow-sm'
                />
              )}
            </div>
          </div>
        </div>
        {state.selectedVersion && (
          <div className='history-export'>
            <VersionPdfExportButton
              documentRef={documentRef}
              documentState={documentState}
              documentTitle={getVersionTitle(state.selectedVersion)}
              snapshotError={snapshotError}
            />
          </div>
        )}
        {documentState?.status === 'ready' && !failed && (
          <PaperZoom
            documentRef={documentRef}
            title={
              isCurrent
                ? currentResume!.displayName
                : getVersionTitle(state.selectedVersion!)
            }
          />
        )}
      </div>
    </div>
  )
}
