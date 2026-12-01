import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import {
  isOfficeFileView,
  renderExperienceFileView,
  type RenderedFilePage,
} from '@/lib/experience-sources/file-view'
import { useExperienceSourcesStore } from '@/store/experience-sources'
import { ZoomableImage } from '../original-preview/image-preview'
import { OriginalPreviewPlaceholder } from '../original-preview/placeholder'
import { PreviewError } from '../original-preview/preview-error'
import { experienceError } from '../utils'

interface Props {
  sourceId: string
  versionId: string
  name: string
  mime: string | null
  initialPage: number
  sheet?: string
}

export default function PagePreview({
  sourceId,
  versionId,
  name,
  mime,
  initialPage,
  sheet,
}: Props) {
  const [request, setRequest] = useState({ page: initialPage })

  const [view, setView] = useState<
    RenderedFilePage & { request: typeof request }
  >()

  const [failure, setFailure] = useState<{
    request: typeof request
    message: string
  }>()

  const error = failure?.request === request ? failure.message : undefined
  const loading = view?.request !== request && !error

  useEffect(() => {
    const controller = new AbortController()
    const signal = controller.signal

    async function load() {
      const blob = isOfficeFileView(name, mime)
        ? undefined
        : await useExperienceSourcesStore
            .getState()
            .original(sourceId, versionId)

      signal.throwIfAborted()

      const rendered = await renderExperienceFileView(
        blob,
        name,
        { sourceId, versionId, page: request.page, sheet },
        signal,
        mime,
      )

      signal.throwIfAborted()
      setView({ ...rendered, request })
    }

    load().catch((cause) => {
      if (!signal.aborted)
        setFailure({ request, message: experienceError(cause) })
    })

    return () => controller.abort()
  }, [sourceId, versionId, name, mime, sheet, request])

  return (
    <div data-file-page-preview className='space-y-3 py-4'>
      {view && (
        <figure className='space-y-3'>
          <figcaption className='flex items-center justify-between gap-2 text-sm text-muted-foreground'>
            {view.pageCount > 1 && (
              <Button
                variant='outline'
                size='sm'
                disabled={loading || view.request.page === 1}
                onClick={() => setRequest({ page: view.request.page - 1 })}
              >
                上一页
              </Button>
            )}
            <span
              className='flex min-w-0 items-center gap-2 text-center'
              role='status'
            >
              {loading && (
                <Spinner
                  className='size-3 shrink-0'
                  aria-label={`正在读取第 ${request.page} 页`}
                />
              )}
              {view.label}
            </span>
            {view.pageCount > 1 && (
              <Button
                variant='outline'
                size='sm'
                disabled={loading || view.request.page === view.pageCount}
                onClick={() => setRequest({ page: view.request.page + 1 })}
              >
                下一页
              </Button>
            )}
          </figcaption>
          <ZoomableImage
            key={view.request.page}
            url={view.dataUrl}
            name={`${name} · ${view.label}`}
          />
        </figure>
      )}
      {error && (
        <PreviewError
          message={error}
          onRetry={() => setRequest({ page: request.page })}
        />
      )}
      {!view && !error && <OriginalPreviewPlaceholder kind='pdf' />}
    </div>
  )
}
