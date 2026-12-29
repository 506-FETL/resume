import { useCallback, useEffect, useState } from 'react'
import {
  isOfficeFileView,
  renderExperienceFileView,
  type RenderedFilePage,
} from '@/modules/experience/adapters/file-view/render'
import { useExperienceSourcesStore } from '@/modules/experience/flows/sources'
import { ContinuousReader } from '../../original-preview/continuous-reader'
import { Sheet } from '../../original-preview/continuous-reader/sheet'
import { ZoomableImage } from '../../original-preview/image-preview'
import { OriginalPreviewPlaceholder } from '../../original-preview/placeholder'
import { PreviewError } from '../../original-preview/preview-error'
import { experienceError } from '../utils'

interface Props {
  sourceId: string
  versionId: string
  name: string
  mime: string | null
  initialPage: number
  sheet?: string
}

type LoadPage = (page: number, signal: AbortSignal) => Promise<RenderedFilePage>

function usePage(load: LoadPage, number: number, initial?: RenderedFilePage) {
  const [attempt, setAttempt] = useState(0)
  const [view, setView] = useState(initial)
  const [error, setError] = useState<string>()

  useEffect(() => {
    if (initial) return

    const controller = new AbortController()
    const { signal } = controller

    load(number, signal)
      .then((next) => {
        if (!signal.aborted) setView(next)
      })
      .catch((cause) => {
        if (!signal.aborted) setError(experienceError(cause))
      })

    return () => controller.abort()
  }, [load, number, attempt, initial])

  return {
    view,
    error,
    retry: () => {
      setError(undefined)
      setAttempt((value) => value + 1)
    },
  }
}

export default function PagePreview({
  sourceId,
  versionId,
  name,
  mime,
  initialPage,
  sheet,
}: Props) {
  const load = useCallback<LoadPage>(
    async (page, signal) => {
      const blob = isOfficeFileView(name, mime)
        ? undefined
        : await useExperienceSourcesStore
            .getState()
            .original(sourceId, versionId)

      signal.throwIfAborted()

      return renderExperienceFileView(
        blob,
        name,
        { sourceId, versionId, page, sheet },
        signal,
        mime,
      )
    },
    [sourceId, versionId, name, mime, sheet],
  )

  const { view, error, retry } = usePage(load, initialPage)
  const [aspect, setAspect] = useState<number>()

  useEffect(() => {
    if (!view || view.pageCount === 1 || sheet) return

    const image = new Image()

    image.onload = () => setAspect(image.naturalWidth / image.naturalHeight)
    image.onerror = () => setAspect(210 / 297)
    image.src = view.dataUrl

    return () => {
      image.onload = null
      image.onerror = null
    }
  }, [view, sheet])

  if (error) return <PreviewError message={error} onRetry={retry} />
  if (!view) return <OriginalPreviewPlaceholder kind='pdf' />

  if (sheet || view.pageCount === 1)
    return (
      <figure data-file-page-preview className='space-y-2 p-3'>
        <figcaption className='text-center text-sm text-muted-foreground'>
          {view.label}
        </figcaption>
        <ZoomableImage url={view.dataUrl} name={name + ' · ' + view.label} />
      </figure>
    )

  if (!aspect) return <OriginalPreviewPlaceholder kind='pdf' />

  return (
    <ContinuousReader
      count={view.pageCount}
      initialPage={initialPage}
      naturalWidth={1040}
    >
      {() =>
        Array.from({ length: view.pageCount }, (_, index) => (
          <Sheet
            key={index}
            number={index + 1}
            initialPage={initialPage}
            aspect={aspect}
          >
            {(onAspect) => (
              <PageImage
                load={load}
                number={index + 1}
                initial={index + 1 === initialPage ? view : undefined}
                onAspect={onAspect}
              />
            )}
          </Sheet>
        ))
      }
    </ContinuousReader>
  )
}

function PageImage({
  load,
  number,
  initial,
  onAspect,
}: {
  load: LoadPage
  number: number
  initial?: RenderedFilePage
  onAspect: (value: number) => void
}) {
  const { view, error, retry } = usePage(load, number, initial)

  if (error)
    return (
      <div className='absolute inset-0 overflow-auto bg-background'>
        <PreviewError message={error} onRetry={retry} />
      </div>
    )
  if (!view)
    return (
      <div className='absolute inset-0 overflow-hidden'>
        <OriginalPreviewPlaceholder kind='pdf' />
      </div>
    )

  return (
    <img
      data-file-page-preview
      className='absolute inset-0 size-full object-contain'
      src={view.dataUrl}
      alt={view.label}
      onLoad={({ currentTarget: image }) =>
        onAspect(image.naturalWidth / image.naturalHeight)
      }
    />
  )
}
