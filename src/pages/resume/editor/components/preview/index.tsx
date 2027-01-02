import type { RefObject } from 'react'
import type { ResumeDocumentStateChange } from '@/modules/template/ui/pagination/types'
import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import {
  useCallback,
  useDeferredValue,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'react'
import { useEditorContent } from '../../hooks/document/use-editor-snapshot'
import { useDebouncedValue } from '@/hooks/timing/use-debounce'
import { buildTemplateResumeData } from '@/modules/template/ui/runtime/context/resume-data-context'
import ScaledReadonlyPreview from '@/modules/template/flows/components/resume/scaled-readonly-preview'
import useResumeConfigStore from '@/modules/resume/store/config'
import useResumeStore from '@/modules/resume/store/form'
import useResumeExportStore from '@/modules/resume/store/export'
import CheckHighlight from '../check-highlight'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { PaperFocus } from './paper-focus'

interface ResumePreviewProps {
  paperFocus?: string
  checksVisible?: boolean
  resumeRef: RefObject<HTMLDivElement | null>
  sourceRef?: RefObject<HTMLDivElement | null>
  onDocumentStateChange?: ResumeDocumentStateChange
  scrollContainerRef?: RefObject<HTMLDivElement | null>
  snapshotOverride?: PersistedResumeSnapshot | null
  projectionReferenceDate?: string
}

export default function ResumePreview({
  paperFocus,
  checksVisible = false,
  resumeRef,
  sourceRef,
  onDocumentStateChange,
  scrollContainerRef,
  snapshotOverride,
  projectionReferenceDate,
}: ResumePreviewProps) {
  const fallbackScrollRef = useRef<HTMLDivElement | null>(null)
  const scrollRef = scrollContainerRef ?? fallbackScrollRef

  const input = useEditorContent()

  // 合并连续输入/粘贴，避免在每个空隙反复渲染和分页；正文写入与保存不延迟。
  const settledInput = useDebouncedValue(input, 180)

  const deferredInput = useDeferredValue(
    input.currentResumeId === settledInput.currentResumeId
      ? settledInput
      : input,
  )

  const spacing = useResumeConfigStore((state) => state.spacing)
  const spacingPreview = useResumeConfigStore((state) => state.spacingPreview)
  const font = useResumeConfigStore((state) => state.font)
  const theme = useResumeConfigStore((state) => state.theme)

  const editorAppearance = useMemo(
    () =>
      snapshotOverride
        ? {
            spacing: snapshotOverride.spacing,
            font: snapshotOverride.font,
            theme: snapshotOverride.theme,
          }
        : {
            spacing: spacingPreview ?? spacing,
            font,
            theme,
          },
    [font, snapshotOverride, spacing, spacingPreview, theme],
  )

  const previewData = useMemo(
    () => buildTemplateResumeData(snapshotOverride ?? deferredInput),
    [snapshotOverride, deferredInput],
  )

  const isSourceCurrent = useCallback(() => {
    if (snapshotOverride) return false

    const current = useResumeStore.getState()
    const config = useResumeConfigStore.getState()

    return (
      (Object.keys(deferredInput) as Array<keyof typeof deferredInput>).every(
        (key) => deferredInput[key] === current[key],
      ) &&
      editorAppearance.spacing === (config.spacingPreview ?? config.spacing) &&
      editorAppearance.font === config.font &&
      editorAppearance.theme === config.theme
    )
  }, [deferredInput, editorAppearance, snapshotOverride])

  useLayoutEffect(() => {
    useResumeExportStore.setState({ isSourceCurrent })

    return () => {
      if (useResumeExportStore.getState().isSourceCurrent === isSourceCurrent)
        useResumeExportStore.setState({ isSourceCurrent: null })
    }
  }, [isSourceCurrent])

  useLayoutEffect(() => {
    if (snapshotOverride || input === deferredInput) return

    const current = useResumeExportStore.getState().documentState

    if (current.status === 'measuring' && !current.signature) return

    onDocumentStateChange?.({
      ...current,
      status: 'measuring',
      signature: null,
      error: null,
    })
  }, [input, deferredInput, snapshotOverride, onDocumentStateChange])

  const handleDocumentStateChange = useCallback<
    NonNullable<ResumeDocumentStateChange>
  >(
    (state) => {
      // 旧预览的测量结果不能把最新正文误标为可导出。
      if (snapshotOverride || isSourceCurrent()) onDocumentStateChange?.(state)
    },
    [isSourceCurrent, onDocumentStateChange, snapshotOverride],
  )

  return (
    <div
      ref={scrollRef}
      className='relative min-h-0 flex-1 overflow-auto p-3 md:p-8'
    >
      <ScaledReadonlyPreview
        invalidBindingAction={
          !snapshotOverride && (
            <Button asChild size='sm' variant='outline'>
              <Link to='/resume'>返回我的简历</Link>
            </Button>
          )
        }
        data={previewData}
        appearance={editorAppearance}
        documentRef={resumeRef}
        sourceRef={sourceRef}
        onDocumentStateChange={handleDocumentStateChange}
        projectionReferenceDate={projectionReferenceDate}
      />
      {!snapshotOverride && paperFocus && (
        <PaperFocus selector={paperFocus} scrollRef={scrollRef} />
      )}
      {!snapshotOverride && (
        <CheckHighlight
          enabled={checksVisible}
          rootRef={resumeRef}
          scrollRef={scrollRef}
        />
      )}
    </div>
  )
}
