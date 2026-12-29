import { resumeReferenceDate } from '@/modules/resume/contracts/history'
import type { RefObject } from 'react'
import type {
  ResumeDocumentState,
  ResumeDocumentStateChange,
} from '@/modules/template/ui/pagination/types'
import type { ResumeSnapshot } from '@/modules/resume/contracts/history'
import {
  memo,
  useCallback,
  use,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { buildTemplateResumeData } from '@/modules/template/ui/runtime/context/resume-data-context'
import ScaledReadonlyPreview from '@/modules/template/flows/components/resume/scaled-readonly-preview'
import StaticResumePaper from '@/modules/template/flows/components/resume/static-resume-paper'
import { resolveTemplateReference } from '@/modules/template/domain/binding'
import { templateKey } from '@/modules/template/contracts/catalog-keys'
import { useResumeTemplateStore } from '@/modules/template/store'
import { useTemplateImageStore } from '@/modules/template/store/images'
import { HistoryPaperContext, paperViewport } from './paper'

interface HistoryResumePreviewProps {
  projectionReferenceDate?: string
  documentRef: RefObject<HTMLDivElement | null>
  onDocumentStateChange?: ResumeDocumentStateChange
  snapshot: ResumeSnapshot
}

function HistoryResumePreview(props: HistoryResumePreviewProps) {
  const cache = use(HistoryPaperContext)

  const date = props.projectionReferenceDate ?? resumeReferenceDate(new Date())

  const [cached, setCached] = useState(() => cache?.paper)

  const paper =
    cached?.snapshot === props.snapshot &&
    cached.projectionDate === date &&
    cached.viewport === paperViewport()
      ? cached
      : undefined

  const { onDocumentStateChange } = props

  useLayoutEffect(() => {
    if (paper) onDocumentStateChange?.(paper.state)
  }, [onDocumentStateChange, paper])

  useEffect(() => {
    if (!paper) return

    const resize = () => {
      if (paper.viewport !== paperViewport()) setCached(undefined)
    }

    const observer = new MutationObserver(resize)

    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    })

    window.addEventListener('resize', resize)

    return () => {
      observer.disconnect()
      window.removeEventListener('resize', resize)
    }
  }, [paper])

  return paper ? (
    <StaticResumePaper paper={paper} documentRef={props.documentRef} />
  ) : (
    <LivePreview {...props} projectionReferenceDate={date} />
  )
}

function LivePreview({
  snapshot,
  projectionReferenceDate,
  documentRef,
  onDocumentStateChange,
}: HistoryResumePreviewProps & { projectionReferenceDate: string }) {
  const cache = use(HistoryPaperContext)

  const latestRef = useRef<{
    state: ResumeDocumentState
    pages: HTMLDivElement
  } | null>(null)

  const previewData = useMemo(
    () => buildTemplateResumeData(snapshot),
    [snapshot],
  )

  const report = useCallback(
    (state: ResumeDocumentState) => {
      latestRef.current = documentRef.current
        ? { state, pages: documentRef.current }
        : null

      onDocumentStateChange?.(state)
    },
    [onDocumentStateChange, documentRef],
  )

  useLayoutEffect(() => {
    return () => {
      const live = latestRef.current

      if (!live) return

      const { pages, state } = live

      if (
        !cache?.active ||
        state?.status !== 'ready' ||
        !pages?.offsetWidth ||
        pages.dataset.paginationStatus !== 'ready'
      )
        return

      const key = templateKey(
        resolveTemplateReference(snapshot.templateBinding),
      )

      const definition = useResumeTemplateStore.getState().definitions[key]

      if (definition?.status !== 'ready') return

      const releases = definition.data.assets.map((asset) =>
        useTemplateImageStore.getState().retain(asset.sha256),
      )

      cache.paper?.release()

      cache.paper = {
        snapshot,
        projectionDate: projectionReferenceDate,
        viewport: paperViewport(),
        pages: pages.cloneNode(true) as HTMLDivElement,
        width: pages.offsetWidth,
        height: pages.offsetHeight,
        state,
        release: () => releases.forEach((release) => release()),
      }
    }
  }, [cache, snapshot, projectionReferenceDate, documentRef])

  return (
    <ScaledReadonlyPreview
      data={previewData}
      documentRef={documentRef}
      onDocumentStateChange={report}
      appearance={snapshot}
      projectionReferenceDate={projectionReferenceDate}
    />
  )
}

export const HistoryPreviewDocument = memo(HistoryResumePreview)

export default HistoryPreviewDocument
