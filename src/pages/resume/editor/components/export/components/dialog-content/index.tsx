import { useExportReadiness } from '../../use-export-readiness'
import type { CheckFilter } from '@/pages/resume/editor/store/checks'
import type { PreparationRecord } from '@/modules/optimization/domain/preparation/types'
import { useShallow } from 'zustand/react/shallow'
import { useEditorSnapshot } from '@/pages/resume/editor/hooks/document/use-editor-snapshot'
import { ExportSummary } from './summary'
import { useMemo } from 'react'
import { toast } from 'sonner'
import { ExportFooter, ExportNotes, type ExportFormat } from '../../footer'
import { ExportSummarySkeleton } from '../../skeleton'
import { checkResume } from '@/modules/optimization/application/content-check'
import useResumeExportStore from '@/modules/resume/store/export'
import useResumeStore from '@/modules/resume/store/form'
import useUserStore from '@/modules/identity/store'
import { useResumeReviewStore } from '@/pages/resume/editor/review-store'
import { useResumeCheckStore } from '@/pages/resume/editor/store/checks'

interface ExportContentProps {
  format: ExportFormat
  open: boolean
  enabled: boolean
  busy: boolean
  setBusy: (busy: boolean) => void
  clickFailure: string | null
  setClickFailure: (failure: string | null) => void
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
  clickFailure,
  setClickFailure,
  setOpen,
  viewChecks,
}: ExportContentProps) {
  const ready = useExportReadiness()

  const initialized = useResumeStore((state) => state.isInitialized)

  const checks = useResumeCheckStore(
    useShallow(
      ({
        identity,
        record,
        snapshotSignature,
        ruleStatus,
        issues,
        sourceStatus,
        proofreadStatus,
      }) => ({
        identity,
        record,
        snapshotSignature,
        ruleStatus,
        issues,
        sourceStatus,
        proofreadStatus,
      }),
    ),
  )

  const ownerId = useUserStore((state) => state.currentUser?.id ?? null)
  const reviewActive = useResumeReviewStore((state) => state.active)
  const resumeId = useResumeStore((state) => state.currentResumeId)
  const identity = `${ownerId ?? 'guest'}:${resumeId}`
  const sameIdentity = checks.identity === identity
  const record = sameIdentity ? checks.record : null

  const snapshot = useEditorSnapshot(enabled && initialized)

  const snapshotSignature = snapshot ? JSON.stringify(snapshot) : ''
  const snapshotKey = JSON.stringify([identity, snapshotSignature])

  const localCheck = useMemo(() => {
    if (!snapshot) return null

    try {
      return {
        result: checkResume(snapshot, record ?? EMPTY_RECORD),
        failed: false,
      }
    } catch {
      return { result: null, failed: true }
    }
  }, [snapshot, record])

  const currentChecks =
    sameIdentity && checks.snapshotSignature === snapshotSignature

  const rulesFailed =
    !!localCheck?.failed ||
    (currentChecks && checks.ruleStatus === 'error') ||
    clickFailure === snapshotKey

  const additionalIssues = currentChecks
    ? checks.issues.filter((issue) => issue.source !== 'rule')
    : []

  const issues = [...(localCheck?.result?.issues ?? []), ...additionalIssues]

  const snapshotReady = !!snapshot && !!resumeId && !reviewActive
  const blocked = !open || busy || !snapshotReady
  const sourceStatus = sameIdentity ? checks.sourceStatus : 'loading'

  const rules = rulesFailed
    ? 'error'
    : currentChecks
      ? checks.ruleStatus
      : 'checking'

  const formatReady = format === 'pdf' ? ready.pdfReady : ready.wordReady

  const exportDocument = async () => {
    if (busy || useResumeReviewStore.getState().active) return

    const current = useResumeStore.getState()
    const currentOwner = useUserStore.getState().currentUser?.id ?? null
    const currentIdentity = `${currentOwner ?? 'guest'}:${current.currentResumeId}`
    const exporter = useResumeExportStore.getState()

    if (!current.isInitialized || !current.currentResumeId) return
    if (currentIdentity !== identity || !snapshotReady) return
    if (
      !exporter.isSourceCurrent?.() ||
      exporter.documentState.status !== 'ready'
    )
      return
    if (format === 'pdf' && !exporter.handlePrint) return
    if (format === 'word' && !exporter.sourceRef?.current) return

    const latestSnapshot = current.getPersistedSnapshot()
    const latestSignature = JSON.stringify(latestSnapshot)

    const latestChecks = useResumeCheckStore.getState()

    const latestRecord =
      latestChecks.identity === currentIdentity ? latestChecks.record : null

    try {
      checkResume(latestSnapshot, latestRecord ?? EMPTY_RECORD)
    } catch {
      setClickFailure(JSON.stringify([currentIdentity, latestSignature]))
      toast.warning('暂时无法完成检查，仍会继续导出')
    }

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
              aiEvidence={localCheck?.result?.aiEvidence ?? []}
              rules={rules}
              source={sourceStatus}
              proofread={sameIdentity ? checks.proofreadStatus : 'idle'}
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
