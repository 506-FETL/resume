import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Skeleton } from '@/components/ui/skeleton'
import { experienceError } from '../../library/utils'
import { ContinuousReader } from '../continuous-reader'
import { Sheet } from '../continuous-reader/sheet'
import { cachePdfFirstPage, copyPdfCanvas } from './pdf-page-cache'
import { PreviewError } from '../preview-error'
import { usePdfPreview } from './use-pdf-preview'

export default function PdfPreview({ blob }: { blob: Blob }) {
  const [count, setCount] = useState(0)

  return (
    <ContinuousReader count={count}>
      {(width) => (
        <PdfPages
          blob={blob}
          width={width}
          knownCount={count}
          onCount={setCount}
        />
      )}
    </ContinuousReader>
  )
}

function PdfPages({
  blob,
  width,
  knownCount,
  onCount,
}: {
  blob: Blob
  width: number
  knownCount: number
  onCount: (count: number) => void
}) {
  const pdf = usePdfPreview(blob, width)
  const count = pdf.document?.numPages ?? pdf.cached?.pageCount ?? knownCount

  useLayoutEffect(() => {
    onCount(count)
  }, [count, onCount])

  if (pdf.error && !count)
    return <PreviewError message={pdf.error} onRetry={pdf.retry} />
  if (!count)
    return (
      <Skeleton
        className='aspect-[210/297] w-full'
        aria-label='正在打开 PDF 原件'
      />
    )

  return Array.from({ length: count }, (_, index) => (
    <Sheet key={index} number={index + 1} initialPage={1}>
      {(onAspect) => (
        <PdfPage
          blob={blob}
          pdf={pdf}
          number={index + 1}
          width={width}
          onAspect={onAspect}
        />
      )}
    </Sheet>
  ))
}

function PdfPage({
  blob,
  pdf,
  number,
  width,
  onAspect,
}: {
  blob: Blob
  pdf: ReturnType<typeof usePdfPreview>
  number: number
  width: number
  onAspect: (ratio: number) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [error, setError] = useState<string>()
  const [attempt, setAttempt] = useState(0)
  const [loading, setLoading] = useState(true)
  const { document: source, request, pixelRatio } = pdf
  const cached = number === 1 ? pdf.cached : undefined

  useEffect(() => {
    const host = ref.current!

    if (!width) return
    if (cached) {
      host.replaceChildren(copyPdfCanvas(cached.canvas))
      onAspect(cached.canvas.width / cached.canvas.height)
      setLoading(false)
      setError(undefined)

      return
    }
    if (!source) {
      request(true)

      return
    }

    let active = true
    let cancel: (() => void) | undefined

    setLoading(true)
    setError(undefined)

    async function render(document: NonNullable<typeof source>) {
      const page = await document.getPage(number)

      if (!active) return

      const natural = page.getViewport({ scale: 1 })
      const ratio = natural.width / natural.height

      onAspect(ratio)

      // 高倍缩放时限制位图长边，避免一张纸占用过多显存。
      const scale = Math.min(
        (width * pixelRatio) / natural.width,
        3200 / Math.max(natural.width, natural.height),
      )

      const viewport = page.getViewport({ scale })
      const canvas = window.document.createElement('canvas')

      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      canvas.style.width = '100%'
      canvas.style.height = '100%'
      canvas.setAttribute('role', 'img')
      canvas.setAttribute('aria-label', `原件第 ${number} 页`)

      const task = page.render({
        canvas,
        canvasContext: canvas.getContext('2d')!,
        viewport,
      })

      cancel = () => task.cancel()

      try {
        await task.promise
      } finally {
        page.cleanup()
      }

      if (!active) return
      if (number === 1)
        cachePdfFirstPage(blob, {
          canvas,
          availableWidth: width,
          pixelRatio,
          pageCount: document.numPages,
        })

      host.replaceChildren(canvas)
      setLoading(false)
    }

    render(source).catch((cause) => {
      if (active) setError(experienceError(cause))
    })

    return () => {
      active = false
      cancel?.()
    }
  }, [
    blob,
    source,
    pixelRatio,
    cached,
    number,
    width,
    onAspect,
    attempt,
    request,
  ])

  return (
    <>
      <div
        ref={ref}
        className='absolute inset-0'
        aria-busy={loading && !error}
      />
      {error || (!cached && pdf.error) ? (
        <div className='absolute inset-0 overflow-auto bg-background'>
          <PreviewError
            message={error ?? pdf.error!}
            onRetry={error ? () => setAttempt((value) => value + 1) : pdf.retry}
          />
        </div>
      ) : (
        loading && <Skeleton className='absolute inset-0 rounded-none' />
      )}
    </>
  )
}
