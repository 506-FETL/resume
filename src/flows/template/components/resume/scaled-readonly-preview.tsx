import { resumeReferenceDate } from '@/modules/resume/contracts/history'
import { useResumeStyles } from '@/flows/editor/hooks/use-resume-styles'
import type { Ref } from 'react'
import type { ResumeDocumentStateChange } from '@/modules/template/ui/pagination/types'
import type { TemplateResumeData } from '@/modules/template/ui/runtime/context/resume-data-context'
import type { TemplateDefinition } from '@/modules/template/domain/definition-schema'
import type { ResumeAppearanceConfig } from '@/modules/resume/contracts/schema/config/appearance'
import { memo, useLayoutEffect } from 'react'
import { ResumeTemplateRuntime } from '@/modules/template/ui/runtime/ResumeTemplateRuntime'
import { useResolvedResumeTemplate } from '@/flows/template/preview/use-resolved-resume-template'
import { DEFAULT_RESUME_FONT_FAMILY_NAME } from '@/modules/resume/contracts/schema/config/font'
import ScaledResumeDocument from '@/modules/template/ui/pagination/scaled-resume-document'
import TemplateResourceStatus from '@/modules/template/ui/template-resource-status'

interface ScaledReadonlyPreviewProps {
  data: TemplateResumeData
  appearance: Partial<ResumeAppearanceConfig>
  definition?: TemplateDefinition | null
  assetUrls?: ReadonlyMap<string, string>
  className?: string
  firstPageOnly?: boolean
  documentRef?: Ref<HTMLDivElement>
  sourceRef?: Ref<HTMLDivElement>
  onDocumentStateChange?: ResumeDocumentStateChange
  projectionReferenceDate?: string
}

function ScaledReadonlyPreview({
  data,
  appearance,
  definition,
  assetUrls: suppliedAssetUrls,
  className,
  firstPageOnly,
  documentRef,
  sourceRef,
  onDocumentStateChange,
  projectionReferenceDate = resumeReferenceDate(new Date()),
}: ScaledReadonlyPreviewProps) {
  const { resource, retry, assetUrls } = useResolvedResumeTemplate({
    binding: data.templateBinding,
    definition,
    assetUrls: suppliedAssetUrls,
  })

  const { appearance: effectiveAppearance } = useResumeStyles(appearance)

  const error = resource.status === 'error' ? resource.error.message : null

  useLayoutEffect(() => {
    if (resource.status !== 'ready') {
      onDocumentStateChange?.({
        status: error ? 'error' : 'measuring',
        error,
        signature: null,
        fontFamily: DEFAULT_RESUME_FONT_FAMILY_NAME,
        fontWeights: [400, 600, 700],
      })
    }
  }, [resource.status, error, onDocumentStateChange])

  if (resource.status !== 'ready')
    return (
      <div className='mx-auto w-full max-w-[794px]'>
        <TemplateResourceStatus error={error ?? undefined} onRetry={retry} />
      </div>
    )

  return (
    <ScaledResumeDocument
      definition={resource.data}
      appearance={effectiveAppearance}
      contentVersion={JSON.stringify([
        data,
        resource.data,
        effectiveAppearance,
        projectionReferenceDate,
      ])}
      firstPageOnly={firstPageOnly}
      documentRef={documentRef}
      sourceRef={sourceRef}
      onStateChange={onDocumentStateChange}
      className={className}
    >
      <ResumeTemplateRuntime
        data={data}
        definition={resource.data}
        appearance={effectiveAppearance}
        projectionReferenceDate={projectionReferenceDate}
        assetUrls={assetUrls}
      />
    </ScaledResumeDocument>
  )
}

export default memo(ScaledReadonlyPreview)
