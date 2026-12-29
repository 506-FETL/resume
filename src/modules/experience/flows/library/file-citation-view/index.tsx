import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { sourceReadQuery } from '@/modules/experience/store/reads'
import { createDeferredComponent } from '@/components/deferred-content'
import type { ExperienceSourceReadResult } from '@/modules/experience/contracts/types'
import { useExperienceSourcesStore } from '@/modules/experience/store'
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

export default function FileCitationView({
  sourceId,
  versionId,
  page,
  sheet,
  onLoaded,
}: Props) {
  const owner = useExperienceSourcesStore((state) => state.ownerId)

  const {
    data: detail,
    error,
    refetch,
  } = useQuery(sourceReadQuery(owner, sourceId, versionId))

  useEffect(() => {
    if (detail) onLoaded?.(detail)
  }, [detail, onLoaded])

  if (error && !detail)
    return (
      <PreviewError
        message={experienceError(error)}
        onRetry={() => refetch()}
      />
    )
  if (!detail) return <OriginalPreviewPlaceholder kind='pdf' />

  const { fileName, fileMime } = detail.version

  if (!fileName)
    return <ExperienceSourceReader sourceId={sourceId} versionId={versionId} />
  if (page || sheet || needsPagePreview(fileName, fileMime))
    return (
      <PagePreview
        key={JSON.stringify([owner, sourceId, versionId, page, sheet])}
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
