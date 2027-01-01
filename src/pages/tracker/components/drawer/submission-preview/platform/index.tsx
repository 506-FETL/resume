import type { JobSubmissionMaterial } from '@/modules/tracker/contracts/submissions'
import { buildTemplateResumeData } from '@/modules/template/ui/runtime/context/resume-data-context'
import ScaledReadonlyPreview from '@/modules/template/flows/components/resume/scaled-readonly-preview'
import { useMemo } from 'react'

export default function PlatformPreview({
  material,
}: {
  material: Extract<JobSubmissionMaterial, { kind: 'platform' }>
}) {
  const data = useMemo(
    () => buildTemplateResumeData(material.snapshot),
    [material.snapshot],
  )

  return (
    <ScaledReadonlyPreview
      data={data}
      appearance={material.snapshot}
      projectionReferenceDate={material.projectionReferenceDate}
      definition={material.definition}
    />
  )
}
