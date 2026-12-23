import { readingLayout } from '@/flows/share/reading-layout'
import type { ReadingZoom } from '../reading-toolbar'
import type { ResumeDocumentState } from '@/modules/template/ui/pagination/types'
import type { ViewState } from '../../types'
import type { useShareView } from '../../hooks/use-share-view'
import { lazy, Suspense, useCallback, useMemo, useRef, useState } from 'react'
import { A4_PAGE_WIDTH } from '@/modules/template/ui/pagination/const'
import { buildTemplateResumeData } from '@/modules/template/ui/runtime/context/resume-data-context'
import ScaledReadonlyPreview from '@/flows/template/components/resume/scaled-readonly-preview'
import { DEFAULT_RESUME_FONT_FAMILY_NAME } from '@/modules/resume/contracts/schema/config/font'
import PdfExport from '../../../components/pdf-export'
import { ReadingToolbar } from '../reading-toolbar'

const INITIAL_DOCUMENT_STATE: ResumeDocumentState = {
  status: 'measuring',
  signature: null,
  fontFamily: DEFAULT_RESUME_FONT_FAMILY_NAME,
  fontWeights: [400, 600, 700],
  error: null,
}

const ShareResumeComments = lazy(() => import('../share-resume-comments'))

export function ReadingDocument({
  state,
  readingZoom,
  setReadingZoom,
  commentsOpen,
  setCommentsOpen,
  refreshCommentAccess,
  onAccessInvalidated,
}: {
  state: Extract<ViewState, { phase: 'ready' }>
  readingZoom: ReadingZoom
  setReadingZoom: (value: ReadingZoom) => void
  commentsOpen: boolean
  setCommentsOpen: (open: boolean) => void
  refreshCommentAccess: ReturnType<typeof useShareView>['refreshCommentAccess']
  onAccessInvalidated: () => void
}) {
  const documentRef = useRef<HTMLDivElement>(null)

  const [documentState, setDocumentState] = useState<ResumeDocumentState>(
    INITIAL_DOCUMENT_STATE,
  )

  const { snapshot, templateDefinition: definition } = state

  const measuredContentRef = useRef<{
    snapshot: typeof snapshot
    definition: typeof definition
  } | null>(null)

  const handleDocumentStateChange = useCallback(
    (next: ResumeDocumentState) => {
      measuredContentRef.current = { snapshot, definition }
      setDocumentState(next)
    },
    [snapshot, definition],
  )

  const exportDocumentState =
    measuredContentRef.current?.snapshot === snapshot &&
    measuredContentRef.current?.definition === definition
      ? documentState
      : INITIAL_DOCUMENT_STATE

  const previewData = useMemo(
    () => buildTemplateResumeData(snapshot),
    [snapshot],
  )

  return (
    <div className='min-h-dvh bg-muted/30'>
      <header className={readingLayout.heading}>
        <div className='min-w-0 flex-1'>
          <h1 className='truncate text-base font-semibold'>
            {state.displayName || '简历'}
          </h1>
          <p className='text-xs text-muted-foreground'>
            {state.sourceKind === 'current' ? '随编辑更新' : '固定版本'}
          </p>
        </div>
        <PdfExport
          contentRef={documentRef}
          documentState={exportDocumentState}
          documentTitle={state.displayName || '简历'}
        />
        <div className={readingLayout.tools}>
          <ReadingToolbar zoom={readingZoom} onZoomChange={setReadingZoom} />
        </div>
      </header>
      <main className={readingLayout.body} aria-label='简历阅读区' tabIndex={0}>
        <div
          className='mx-auto max-w-none bg-background shadow-sm'
          style={{
            width:
              readingZoom === 'fit'
                ? `min(100%, ${A4_PAGE_WIDTH})`
                : `calc(${A4_PAGE_WIDTH} * ${readingZoom / 100})`,
          }}
        >
          <ScaledReadonlyPreview
            data={previewData}
            appearance={state.snapshot}
            definition={state.templateDefinition}
            documentRef={documentRef}
            onDocumentStateChange={handleDocumentStateChange}
            projectionReferenceDate={state.projectionReferenceDate}
          />
        </div>
      </main>
      {state.commentAccess ? (
        <Suspense fallback={null}>
          <ShareResumeComments
            key={state.commentAccess.privacyKey}
            access={state.commentAccess.context}
            refreshAccess={refreshCommentAccess}
            onAccessInvalidated={onAccessInvalidated}
            rootRef={documentRef}
            sourceLabel={`${state.displayName || '简历'}${state.sourceKind === 'current' ? ' · 随编辑更新' : state.releaseNo ? ` · 固定版本 · 第 ${state.releaseNo} 次发布` : ' · 固定版本'}`}
            allowComments={state.allowComments}
            open={commentsOpen}
            onOpenChange={setCommentsOpen}
            layoutRevision={`${JSON.stringify(documentState.signature)}:${readingZoom}`}
            documentRevision={state.documentRevision}
          />
        </Suspense>
      ) : null}
    </div>
  )
}
