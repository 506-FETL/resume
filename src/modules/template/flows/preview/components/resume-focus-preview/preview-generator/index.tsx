import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import type { ResumeDocumentState } from '@/modules/template/ui/pagination/types'
import type { ResumePreviewPaper } from '@/modules/template/flows/preview/preview-types'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import CanonicalPagedDocument from '@/modules/template/ui/pagination/canonical-paged-document'
import { ResumeTemplateRuntime } from '@/modules/template/ui/runtime/ResumeTemplateRuntime'
import { buildTemplateResumeData } from '@/modules/template/ui/runtime/context/resume-data-context'
import { useResolvedResumeTemplate } from '@/modules/template/flows/preview/use-resolved-resume-template'
import { normalizeResumeAppearance } from '@/modules/resume/contracts/schema/config/appearance'

export default function PreviewGenerator({
  snapshot,
  projectionReferenceDate,
  signal,
  retry,
  onReady,
  onError,
}: {
  projectionReferenceDate: string
  snapshot: PersistedResumeSnapshot
  signal: AbortSignal
  retry: boolean
  onReady: (paper: ResumePreviewPaper) => void
  onError: (error: unknown) => void
}) {
  const documentRef = useRef<HTMLDivElement>(null)
  const capturingRef = useRef(false)
  const retriedRef = useRef(false)
  const data = useMemo(() => buildTemplateResumeData(snapshot), [snapshot])

  const appearance = useMemo(
    () => normalizeResumeAppearance(snapshot),
    [snapshot],
  )

  const {
    resource,
    retry: retryTemplate,
    assetUrls,
  } = useResolvedResumeTemplate({
    binding: snapshot.templateBinding,
  })

  useEffect(() => {
    if (resource.status !== 'error') return

    if (retry && !retriedRef.current && retryTemplate) {
      retriedRef.current = true
      retryTemplate().catch(onError)

      return
    }

    onError(resource.error)
  }, [onError, retry, resource, retryTemplate])

  const setMeasurementSource = useCallback((source: HTMLDivElement | null) => {
    if (source) source.inert = true
  }, [])

  const onDocumentStateChange = useCallback(
    (state: ResumeDocumentState) => {
      if (state.status === 'error') {
        onError(new Error(state.error ?? '预览排版失败'))

        return
      }
      if (state.status !== 'ready' || capturingRef.current) return

      const page =
        documentRef.current?.querySelector<HTMLElement>('[data-resume-page]')

      if (!page) {
        onError(new Error('预览未生成纸页'))

        return
      }

      capturingRef.current = true

      capturePaper(page, signal).then(onReady, onError)
    },
    [onError, onReady, signal],
  )

  const definition = resource.status === 'ready' ? resource.data : null

  const content = useMemo(
    () =>
      definition && {
        data,
        definition,
        appearance,
        projectionReferenceDate,
        assetUrls,
      },
    [data, definition, appearance, projectionReferenceDate, assetUrls],
  )

  if (!content) return null

  return (
    <CanonicalPagedDocument
      firstPageOnly
      appearance={appearance}
      definition={content.definition}
      contentVersion={content}
      documentRef={documentRef}
      sourceRef={setMeasurementSource}
      onStateChange={onDocumentStateChange}
    >
      <ResumeTemplateRuntime {...content} />
    </CanonicalPagedDocument>
  )
}

async function capturePaper(
  page: HTMLElement,
  signal: AbortSignal,
): Promise<ResumePreviewPaper> {
  const clone = page.cloneNode(true) as HTMLElement
  const style = getComputedStyle(page)
  const width = parseFloat(style.width)
  const height = parseFloat(style.height)
  const copies = new Map<string, string>()

  clone
    .querySelectorAll('[data-resume-comment-ui]')
    .forEach((node) => node.remove())

  const images = clone.querySelectorAll<HTMLImageElement>('img[src^="blob:"]')

  try {
    // 模板资源会在引擎卸载后释放；成品持有自己的 URL，直到缓存淘汰。
    for (const image of images) {
      const url = image.src
      let copy = copies.get(url)

      if (!copy) {
        const response = await fetch(url, { signal })
        const blob = await response.blob()

        signal.throwIfAborted()
        copy = URL.createObjectURL(blob)
        copies.set(url, copy)
      }

      image.src = copy
    }

    signal.throwIfAborted()

    return {
      html: clone.outerHTML,
      width,
      height,
      objectUrls: [...copies.values()],
    }
  } catch (error) {
    copies.forEach((url) => URL.revokeObjectURL(url))

    throw error
  }
}
