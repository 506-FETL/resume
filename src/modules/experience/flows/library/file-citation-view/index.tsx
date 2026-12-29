import { useEffect, useState } from 'react'
import { createDeferredComponent } from '@/components/deferred-content'
import type { ExperienceSourceReadResult } from '@/modules/experience/contracts/types'
import { useExperienceSourcesStore } from '@/modules/experience/flows/sources'
import ExperienceOriginalPreview from '../../original-preview'
import { OriginalPreviewPlaceholder } from '../../original-preview/placeholder'
import { needsPagePreview } from '../../original-preview/prepare'
import { PreviewError } from '../../original-preview/preview-error'
import { ExperienceSourceReader } from '../source-reader'
import { experienceError } from '../utils'

const PagePreview = createDeferredComponent(
  () => import('./page-preview'),
  '文件预览',
  <OriginalPreviewPlaceholder kind='pdf' />,
)

interface Props {
  sourceId: string
  versionId: string
  page?: number
  sheet?: string
  onLoaded?: (result: ExperienceSourceReadResult) => void
}

export default function FileCitationView(props: Props) {
  const generation = useExperienceSourcesStore((state) => state.generation)

  return (
    <FileContent
      key={JSON.stringify([generation, props.sourceId, props.versionId])}
      {...props}
    />
  )
}

function FileContent({ sourceId, versionId, page, sheet, onLoaded }: Props) {
  const [attempt, setAttempt] = useState(0)
  const [detail, setDetail] = useState<ExperienceSourceReadResult>()
  const [error, setError] = useState<string>()

  useEffect(() => {
    let current = true

    useExperienceSourcesStore
      .getState()
      .read(sourceId, versionId, 0, attempt > 0)
      .then((result) => {
        if (!current) return

        onLoaded?.(result)
        setDetail(result)
      })
      .catch((cause) => {
        if (current) setError(experienceError(cause))
      })

    return () => {
      current = false
    }
  }, [sourceId, versionId, attempt, onLoaded])

  if (error)
    return (
      <PreviewError
        message={error}
        onRetry={() => {
          setError(undefined)
          setAttempt((value) => value + 1)
        }}
      />
    )
  if (!detail) return <OriginalPreviewPlaceholder kind='pdf' />

  const { fileName, fileMime } = detail.version

  if (!fileName)
    return <ExperienceSourceReader sourceId={sourceId} versionId={versionId} />
  if (page || sheet || needsPagePreview(fileName, fileMime))
    return (
      <PagePreview
        key={JSON.stringify([page, sheet])}
        sourceId={sourceId}
        versionId={versionId}
        name={fileName}
        mime={fileMime}
        initialPage={page ?? 1}
        sheet={sheet}
      />
    )

  return (
    <ExperienceOriginalPreview sourceId={sourceId} version={detail.version} />
  )
}
