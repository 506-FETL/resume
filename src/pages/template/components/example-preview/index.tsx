import type { ResumeDocumentStateChange } from '@/modules/template/ui/pagination/types'
import type {
  ExampleRef,
  TemplateCardSummary,
} from '@/modules/template/contracts/source'
import { useCallback, useMemo, useRef, useState } from 'react'
import { buildTemplateResumeData } from '@/modules/template/ui/runtime/context/resume-data-context'
import ScaledReadonlyPreview from '@/modules/template/flows/components/resume/scaled-readonly-preview'
import TemplateResourceStatus from '@/modules/template/ui/template-resource-status'
import { useResolvedResumeTemplate } from '@/modules/template/flows/preview/use-resolved-resume-template'
import { toTemplateBinding } from '@/modules/template/domain/binding'
import { useQuery } from '@tanstack/react-query'
import { workspaceQueryClient } from '@/lib/data/query-client'
import { exampleQuery } from '@/modules/template/store'
import { useTemplatePreview } from '@/modules/template/flows/catalog/hooks/use-template-preview'
import { usePreviewReady } from '../../hooks/use-preview-ready'
import { catalogTemplateRef } from '@/modules/template/flows/catalog/utils'

interface PreviewProps {
  item: TemplateCardSummary
  example: ExampleRef
  preview?: TemplateCardSummary['defaultPreview']
}

export default function ExamplePreview({
  item,
  example,
  preview,
}: PreviewProps) {
  const previewRef = useRef<HTMLDivElement>(null)
  const ready = usePreviewReady(previewRef)

  return (
    <div ref={previewRef}>
      <PreviewDocument
        item={item}
        example={example}
        preview={preview}
        renderDocument={ready}
      />
    </div>
  )
}

function PreviewDocument({
  item,
  example,
  renderDocument,
  preview,
}: PreviewProps & {
  renderDocument: boolean
}) {
  const {
    data: sample,
    error,
    refetch,
  } = useQuery(exampleQuery(example), workspaceQueryClient)

  const template = useResolvedResumeTemplate({
    binding: toTemplateBinding(catalogTemplateRef(item)),
  })

  const data = useMemo(
    () =>
      renderDocument && sample
        ? buildTemplateResumeData({ ...sample.content, type: 'default' })
        : null,
    [sample, renderDocument],
  )

  const thumbnail = useTemplatePreview(preview, true)
  const contentKey = `${item.templateId}@${item.currentVersion}:${example.exampleId}@${example.version}`
  const [revealedKey, setRevealedKey] = useState<string | null>(null)

  const onDocumentStateChange = useCallback<ResumeDocumentStateChange>(
    (state) => {
      if (state.status === 'ready' || state.status === 'error')
        setRevealedKey(contentKey)
    },
    [contentKey],
  )

  // 冷启动完整排版时复用已展示的首页；失败仍展示真实错误和重试入口。
  if (
    thumbnail.url &&
    !error &&
    template.resource.status !== 'error' &&
    (!renderDocument || !sample || template.resource.status !== 'ready')
  )
    return (
      <img
        src={thumbnail.url}
        alt={`${item.name}首页预览`}
        width={preview?.asset.width}
        height={preview?.asset.height}
        className='h-auto w-full'
      />
    )
  if (!sample || !data)
    return (
      <TemplateResourceStatus
        error={error?.message}
        onRetry={() => refetch()}
      />
    )
  if (template.resource.status !== 'ready')
    return (
      <TemplateResourceStatus
        error={
          template.resource.status === 'error'
            ? template.resource.error.message
            : undefined
        }
        onRetry={template.retry}
      />
    )

  const showThumbnail = Boolean(thumbnail.url && revealedKey !== contentKey)

  return (
    <div className='relative'>
      {showThumbnail && (
        <img
          src={thumbnail.url}
          alt={`${item.name}首页预览`}
          width={preview?.asset.width}
          height={preview?.asset.height}
          className='h-auto w-full'
        />
      )}
      <div
        className={
          showThumbnail
            ? 'pointer-events-none absolute inset-x-0 top-0 opacity-0'
            : undefined
        }
        aria-hidden={showThumbnail || undefined}
      >
        <ScaledReadonlyPreview
          data={data}
          definition={template.resource.data}
          assetUrls={template.assetUrls}
          appearance={template.resource.data.appearanceDefaults}
          projectionReferenceDate={sample.projectionReferenceDate}
          onDocumentStateChange={onDocumentStateChange}
        />
      </div>
    </div>
  )
}
