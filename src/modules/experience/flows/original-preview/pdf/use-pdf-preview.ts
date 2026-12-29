import { backgroundFailure } from '@/lib/diagnostics'
import { openPdfDocument } from '@/lib/media/pdf-document'
import { useEffect, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { experienceError } from '../../library/utils'
import { loadPdfEngine } from '@/modules/experience/adapters/file-view/pdf-engine'
import { getPdfFirstPage } from './pdf-page-cache'

export function usePdfPreview(blob: Blob, width: number) {
  const [document, setDocument] = useState<PDFDocumentProxy>()
  const [requested, setRequested] = useState(false)
  const [error, setError] = useState<string>()
  const [attempt, setAttempt] = useState(0)
  const pixelRatio = Math.min(2, window.devicePixelRatio || 1)
  const cached = getPdfFirstPage(blob, width, pixelRatio)
  const needed = requested || (width > 0 && !cached && !document)

  useEffect(() => {
    if (!needed) return

    let active = true
    let dispose: (() => void) | undefined

    async function open() {
      const [[pdfjs, { default: workerUrl }], data] = await Promise.all([
        loadPdfEngine(),
        blob.arrayBuffer(),
      ])

      if (!active) return

      const port = new Worker(workerUrl, { type: 'module' })
      const worker = pdfjs.PDFWorker.create({ port })
      const task = openPdfDocument(pdfjs, data, worker)

      dispose = () => {
        task.destroy().catch(backgroundFailure.cleanup)
        port.terminate()
      }

      const next = await task.promise

      if (active) {
        setRequested(true)
        setDocument(next)
      }
    }

    open().catch((cause) => {
      if (active) setError(experienceError(cause))
    })

    return () => {
      active = false
      dispose?.()
    }
  }, [blob, attempt, needed])

  return {
    document,
    pixelRatio,
    cached,
    error,
    request: setRequested,
    retry: () => {
      setError(undefined)
      setAttempt((value) => value + 1)
    },
  }
}
