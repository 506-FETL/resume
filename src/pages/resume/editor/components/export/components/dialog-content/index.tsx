import { useExportReadiness } from '../../use-export-readiness'
import type { CheckFilter } from '@/pages/resume/editor/store/checks'
import type { PreparationRecord } from '@/modules/optimization/domain/preparation/types'
import { useShallow } from 'zustand/react/shallow'
import { useEditorSnapshot } from '@/pages/resume/editor/hooks/document/use-editor-snapshot'
import { ExportSummary } from './summary'
import { useMemo } from 'react'
import { ExportFooter, ExportNotes, type ExportFormat } from '../../footer'
import { ExportSummarySkeleton } from '../../skeleton'
import { checkResume } from '@/modules/optimization/application/content-check'
import useResumeExportStore from '@/modules/resume/store/export'
import useResumeStore from '@/modules/resume/store/form'
import { useResumeReviewStore } from '@/pages/resume/editor/review-store'
import { useResumeCheckStore } from '@/pages/resume/editor/store/checks'

interface ExportContentProps {
  format: ExportFormat
  open: boolean
  enabled: boolean
  busy: boolean
  setBusy: (busy: boolean) => void
  setOpen: (open: boolean) => void
  viewChecks: (filter: CheckFilter, issueId?: string) => void
}

const EMPTY_RECORD: PreparationRecord = { evidence: [], resolutions: {} }

export default function ExportContent({
  format,
  open,
  enabled,
  busy,
  setBusy,
  setOpen,
  viewChecks,
}: ExportContentProps) {
  const ready = useExportReadiness()

  const initialized = useResumeStore((state) => state.isInitialized)

  const checks = useResumeCheckStore(
    useShallow(
      ({
        sessionId,
        record,
        snapshotRevision,
        ruleStatus,
        aiEvidence,
        issues,
        sourceStatus,
        proofreadStatus,
      }) => ({
        sessionId,
        record,
        snapshotRevision,
        ruleStatus,
        aiEvidence,
        issues,
        sourceStatus,
        proofreadStatus,
      }),
    ),
  )

  const reviewActive = useResumeReviewStore((state) => state.active)
  const resumeId = useResumeStore((state) => state.currentResumeId)
  const sessionId = useResumeStore((state) => state.documentSessionId)
  const revision = useResumeStore((state) => state.documentChangeRevision)
  const sameSession = checks.sessionId === sessionId
  const record = sameSession ? checks.record : null
  const currentChecks = sameSession && checks.snapshotRevision === revision
  const snapshotReady = enabled && initialized && !!resumeId && !reviewActive
  const snapshot = useEditorSnapshot(snapshotReady && !currentChecks)

  const localCheck = useMemo(() => {
    if (!snapshot || currentChecks) return null

    try {
      return checkResume(snapshot, record ?? EMPTY_RECORD)
    } catch {
      return null
    }
  }, [snapshot, currentChecks, record])

  const rulesFailed = currentChecks
    ? checks.ruleStatus === 'error'
    : snapshot && !localCheck

  const issues = currentChecks ? checks.issues : (localCheck?.issues ?? [])

  const aiEvidence = currentChecks
    ? checks.aiEvidence
    : (localCheck?.aiEvidence ?? [])

  const blocked = !open || busy || !snapshotReady
  const sourceStatus = sameSession ? checks.sourceStatus : 'loading'

  const rules = rulesFailed
    ? 'error'
    : currentChecks
      ? checks.ruleStatus
      : 'checking'

  const formatReady = format === 'pdf' ? ready.pdfReady : ready.wordReady

  const exportDocument = async () => {
    if (busy || useResumeReviewStore.getState().active) return

    const current = useResumeStore.getState()

    if (!current.isInitialized || current.documentSessionId !== sessionId)
      return

    const exporter = useResumeExportStore.getState()

    setBusy(true)
    setOpen(false)

    try {
      if (format === 'pdf') await exporter.exportToPdf()
      else exporter.exportToDoc()
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className='min-h-0 flex-1 space-y-3 overflow-y-auto'>
        {!snapshotReady ? (
          reviewActive ? (
            <p role='status' className='text-sm text-muted-foreground'>
              请先回到当前简历，再导出。
            </p>
          ) : (
            <ExportSummarySkeleton />
          )
        ) : (
          <>
            <ExportSummary
              issues={issues}
              aiEvidence={aiEvidence}
              rules={rules}
              source={sourceStatus}
              proofread={sameSession ? checks.proofreadStatus : 'idle'}
              disabled={!open}
              viewChecks={viewChecks}
            />
            <ExportNotes ready={ready} format={format} />
          </>
        )}
      </div>
      <ExportFooter
        format={format}
        onBack={() => setOpen(false)}
        onExport={!blocked && formatReady ? exportDocument : undefined}
      />
    </>
  )
}
