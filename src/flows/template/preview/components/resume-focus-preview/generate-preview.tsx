import type { ResumePreviewPaper } from '../../preview-types'
import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import { ResumeThumbnailContext } from '@/modules/template/ui/runtime/thumbnail-context'
import { createRoot } from 'react-dom/client'
import { ErrorBoundary } from 'react-error-boundary'
import { releasePreviewPaper } from '../../preview-types'
import PreviewGenerator from './preview-generator'

export async function generateResumePreview(
  snapshot: PersistedResumeSnapshot,
  resumeId: string,
  signal: AbortSignal,
  retry: boolean,
  thumbnail: boolean,
  projectionReferenceDate: string,
) {
  signal.throwIfAborted()

  const container = document.createElement('div')

  container.inert = true
  container.setAttribute('aria-hidden', 'true')
  container.dataset.resumePreviewGenerator = resumeId
  container.style.cssText =
    'position:fixed;top:0;left:0;width:210mm;height:0;overflow:hidden;opacity:0;pointer-events:none'

  document.body.append(container)

  const root = createRoot(container)
  let abort: () => void

  try {
    return await new Promise<ResumePreviewPaper>((resolve, reject) => {
      abort = () => reject(signal.reason)
      signal.addEventListener('abort', abort, { once: true })

      root.render(
        <ErrorBoundary fallback={null} onError={reject}>
          <ResumeThumbnailContext value={thumbnail}>
            <PreviewGenerator
              snapshot={snapshot}
              projectionReferenceDate={projectionReferenceDate}
              signal={signal}
              retry={retry}
              onReady={(paper) => {
                if (signal.aborted) releasePreviewPaper(paper)
                else resolve(paper)
              }}
              onError={reject}
            />
          </ResumeThumbnailContext>
        </ErrorBoundary>,
      )
    })
  } finally {
    signal.removeEventListener('abort', abort!)
    root.unmount()
    container.remove()
  }
}
