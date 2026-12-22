import { useEffect, useLayoutEffect, useState } from 'react'
import { renderAsync } from 'docx-preview'
import { Skeleton } from '@/components/ui/skeleton'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'
import { PreviewError } from './preview-error'
import { ContinuousReader } from './continuous-reader'

const FRAME_DOCUMENT = `<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; font-src data: blob:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<style>
  html, body { margin:0; overflow:hidden }
  .docx-wrapper { padding:1px!important; background:transparent!important; display:flex!important; flex-direction:column; align-items:center; gap:16px }
  .docx-wrapper>section.docx { margin:0!important; flex:none; box-shadow:0 0 0 1px #0002,0 1px 3px #0001!important }
</style></head><body></body></html>`

interface DocumentLayout {
  frame: HTMLIFrameElement
  pages: HTMLElement[]
  naturalWidth: number
}

export default function DocxPreview({
  blob,
  name,
}: {
  blob: Blob
  name: string
}) {
  const [frame, setFrame] = useState<HTMLIFrameElement | null>(null)
  const [layout, setLayout] = useState<DocumentLayout>()
  const [error, setError] = useState(false)

  useEffect(() => {
    const doc = frame?.contentDocument

    if (!frame || !doc) return

    let active = true
    const content = doc.createElement('div')
    const styles = doc.createElement('div')

    doc.body.replaceChildren(styles, content)
    setLayout(undefined)

    renderAsync(blob, content, styles, {
      useBase64URL: true,
      renderAltChunks: false,
      ignoreLastRenderedPageBreak: false,
    })
      .then(() => {
        if (!active) return

        const pages = Array.from(
          content.querySelectorAll<HTMLElement>('section.docx'),
        )

        if (!pages.length) throw new Error()

        content
          .querySelectorAll('a')
          .forEach((link) => link.removeAttribute('href'))

        const naturalWidth = pages.reduce(
          (width, item) => Math.max(width, item.getBoundingClientRect().width),
          0,
        )

        setLayout({ frame, pages, naturalWidth: naturalWidth || 816 })
      })
      .catch(() => {
        if (active) setError(true)
      })

    return () => {
      active = false
    }
  }, [blob, frame])

  if (error)
    return (
      <PreviewError
        message='DOCX 预览失败，请重试或下载原件查看。'
        onRetry={() => {
          setFrame(null)
          setError(false)
        }}
      />
    )

  return (
    <ContinuousReader
      count={layout?.pages.length ?? 0}
      sections={layout?.pages}
      naturalWidth={layout?.naturalWidth}
    >
      {(width) => (
        <DocxStack
          width={width}
          layout={layout}
          name={name}
          onFrame={setFrame}
        />
      )}
    </ContinuousReader>
  )
}

function DocxStack({
  width,
  layout,
  name,
  onFrame,
}: {
  width: number
  layout?: DocumentLayout
  name: string
  onFrame: (frame: HTMLIFrameElement) => void
}) {
  const reduced = useReducedMotion()

  useLayoutEffect(() => {
    if (!layout || !width) return

    const { frame, pages, naturalWidth } = layout
    const body = frame.contentDocument?.body

    if (!body) return

    const zoom = String((width - 2) / naturalWidth)

    for (const page of pages) page.style.zoom = zoom

    const resize = () => {
      frame.style.height = Math.ceil(body.getBoundingClientRect().height) + 'px'
    }

    resize()

    const observer = new ResizeObserver(resize)

    observer.observe(body)

    return () => observer.disconnect()
  }, [layout, width])

  return (
    <>
      {!layout && (
        <Skeleton
          className='aspect-[210/297] w-full'
          aria-label='正在排版 DOCX'
        />
      )}
      <iframe
        title={name + ' 原件预览'}
        sandbox='allow-same-origin'
        srcDoc={FRAME_DOCUMENT}
        onLoad={(event) => onFrame(event.currentTarget)}
        className='block h-0 w-full border-0'
        style={{
          opacity: layout ? 1 : 0,
          transition: reduced
            ? 'none'
            : `opacity ${DURATION.base}s cubic-bezier(${EASE.out.join(',')})`,
        }}
      />
    </>
  )
}
