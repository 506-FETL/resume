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

  if (resource.status !== 'ready') return null

  return (
    <CanonicalPagedDocument
      firstPageOnly
      appearance={appearance}
      definition={resource.data}
      contentVersion={JSON.stringify([
        data,
        resource.data,
        appearance,
        projectionReferenceDate,
      ])}
      documentRef={documentRef}
      sourceRef={setMeasurementSource}
      onStateChange={onDocumentStateChange}
    >
      <ResumeTemplateRuntime
        data={data}
        definition={resource.data}
        appearance={appearance}
        projectionReferenceDate={projectionReferenceDate}
        assetUrls={assetUrls}
      />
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
  const objectUrls: string[] = []

  clone
    .querySelectorAll('[data-resume-comment-ui]')
    .forEach((node) => node.remove())

  const attributes = [clone, ...clone.querySelectorAll('*')].flatMap(
    (element) =>
      [...element.attributes].filter((attribute) =>
        attribute.value.includes('blob:'),
      ),
  )

  const urls = new Set(
    attributes.flatMap(
      (attribute) => attribute.value.match(/blob:[^"'\s)<>]+/g) ?? [],
    ),
  )

  let bytes = 0

  try {
    // 模板资源会在引擎卸载后释放；成品持有自己的 URL，直到缓存淘汰。
    for (const url of urls) {
      const response = await fetch(url, { signal })
      const blob = await response.blob()

      signal.throwIfAborted()

      const ownedUrl = URL.createObjectURL(blob)

      objectUrls.push(ownedUrl)
      bytes += blob.size

      for (const attribute of attributes)
        attribute.value = attribute.value.replaceAll(url, ownedUrl)
    }

    signal.throwIfAborted()

    const html = clone.outerHTML

    bytes += html.length * 2

    page.querySelectorAll('img').forEach((image) => {
      bytes += image.naturalWidth * image.naturalHeight * 4
    })

    return { html, width, height, objectUrls, bytes }
  } catch (error) {
    objectUrls.forEach((url) => URL.revokeObjectURL(url))

    throw error
  }
}
