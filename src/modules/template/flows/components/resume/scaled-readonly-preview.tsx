import { resumeReferenceDate } from '@/modules/resume/contracts/history'
import type { Ref, ReactNode } from 'react'
import type { ResumeDocumentStateChange } from '@/modules/template/ui/pagination/types'
import type { TemplateResumeData } from '@/modules/template/ui/runtime/context/resume-data-context'
import type { TemplateDefinition } from '@/modules/template/domain/definition-schema'
import {
  normalizeResumeAppearance,
  type ResumeAppearanceConfig,
} from '@/modules/resume/contracts/schema/config/appearance'
import { memo, useLayoutEffect, useMemo } from 'react'
import { ResumeTemplateRuntime } from '@/modules/template/ui/runtime/ResumeTemplateRuntime'
import { useResolvedResumeTemplate } from '@/modules/template/flows/preview/use-resolved-resume-template'
import { DEFAULT_RESUME_FONT_FAMILY_NAME } from '@/modules/resume/contracts/schema/config/font'
import ScaledResumeDocument from '@/modules/template/ui/pagination/scaled-resume-document'
import TemplateResourceStatus from '@/modules/template/ui/template-resource-status'

interface ScaledReadonlyPreviewProps {
  data: TemplateResumeData
  appearance: Partial<ResumeAppearanceConfig>
  definition?: TemplateDefinition | null
  invalidBindingAction?: ReactNode
  className?: string
  documentRef?: Ref<HTMLDivElement>
  sourceRef?: Ref<HTMLDivElement>
  onDocumentStateChange?: ResumeDocumentStateChange
  projectionReferenceDate?: string
}

function ScaledReadonlyPreview({
  data,
  appearance,
  definition,
  className,
  invalidBindingAction,
  documentRef,
  sourceRef,
  onDocumentStateChange,
  projectionReferenceDate = resumeReferenceDate(new Date()),
}: ScaledReadonlyPreviewProps) {
  const { resource, retry } = useResolvedResumeTemplate({
    binding: data.templateBinding,
    definition,
  })

  const effectiveAppearance = useMemo(
    () => normalizeResumeAppearance(appearance),
    [appearance],
  )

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

  const resolved = resource.status === 'ready' ? resource.data : null

  const content = useMemo(
    () =>
      resolved && {
        data,
        definition: resolved,
        appearance: effectiveAppearance,
        projectionReferenceDate,
      },
    [data, resolved, effectiveAppearance, projectionReferenceDate],
  )

  if (!content)
    return (
      <div className='mx-auto w-full max-w-[794px]'>
        <TemplateResourceStatus error={error ?? undefined} onRetry={retry}>
          {resource.status === 'error' &&
            resource.error.code === 'INVALID_BINDING' &&
            invalidBindingAction}
        </TemplateResourceStatus>
      </div>
    )

  return (
    <ScaledResumeDocument
      definition={content.definition}
      appearance={effectiveAppearance}
      contentVersion={content}
      documentRef={documentRef}
      sourceRef={sourceRef}
      onStateChange={onDocumentStateChange}
      className={className}
    >
      <ResumeTemplateRuntime {...content} />
    </ScaledResumeDocument>
  )
}

export default memo(ScaledReadonlyPreview)
