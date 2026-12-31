import { currentRichTextSession } from '@/modules/resume/application/document/rich-text-session'
import type { ResumeDocumentState } from '@/modules/template/ui/pagination/types'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useResumePrint } from '@/modules/template/ui/pagination/use-resume-print'
import { DEFAULT_RESUME_FONT_FAMILY_NAME } from '@/modules/resume/contracts/schema/config/font'
import { buildResumeShareSnapshotSource } from '@/modules/share/flows/publication/source'
import useCurrentResumeStore from '@/modules/resume/store/current'
import useResumeExportStore from '@/modules/resume/store/export'
import useResumeStore from '@/modules/resume/store/form'
import { useResumeDisplayName } from '../../hooks/document/use-resume-display-name'

export function useWorkspaceDocument() {
  const documentRef = useRef<HTMLDivElement | null>(null)
  const sourceRef = useRef<HTMLDivElement | null>(null)
  const previewScrollRef = useRef<HTMLDivElement | null>(null)

  const [documentState, setDocumentState] = useState<ResumeDocumentState>({
    status: 'measuring',
    signature: null,
    fontFamily: DEFAULT_RESUME_FONT_FAMILY_NAME,
    fontWeights: [400, 600, 700],
    error: null,
  })

  const resumeName = useResumeStore((state) => state.basics.name)
  const currentResumeId = useCurrentResumeStore((state) => state.resumeId)
  const currentDisplayName = useResumeDisplayName()
  const setSourceRef = useResumeExportStore((state) => state.setSourceRef)
  const setHandlePrint = useResumeExportStore((state) => state.setHandlePrint)

  const setExportDocumentState = useResumeExportStore(
    (state) => state.setDocumentState,
  )

  const handlePrint = useResumePrint({
    contentRef: documentRef,
    documentState,
    documentTitle: resumeName ? `${resumeName}-简历` : '我的简历',
  })

  useEffect(() => {
    setSourceRef(sourceRef)
  }, [setSourceRef])

  useEffect(() => {
    setExportDocumentState(documentState)
  }, [documentState, setExportDocumentState])

  useEffect(() => {
    setHandlePrint(handlePrint)

    return () => setHandlePrint(null)
  }, [setHandlePrint, handlePrint])

  const getShareSnapshot = useCallback(async () => {
    currentRichTextSession(currentResumeId)?.flush()

    const before = useResumeStore.getState()

    if (before.currentResumeId !== currentResumeId || before.mode !== 'online')
      throw new Error('简历已切换，请重新打开分享')
    if (before.pendingChanges || before.isSyncing) await before.manualSync()

    const current = useResumeStore.getState()

    if (
      current.currentResumeId !== currentResumeId ||
      current.mode !== 'online'
    )
      throw new Error('简历已切换，请重新打开分享')
    if (current.pendingChanges || current.syncError)
      throw new Error(current.syncError ?? '简历尚未保存，请保存完成后再分享')

    return buildResumeShareSnapshotSource(
      current.getPersistedSnapshot(),
      currentDisplayName,
    )
  }, [currentResumeId, currentDisplayName])

  return {
    documentRef,
    sourceRef,
    previewScrollRef,
    documentState,
    setDocumentState,
    currentResumeId,
    currentDisplayName,
    getShareSnapshot,
  }
}
