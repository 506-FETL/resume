import type { ResumePreviewData } from '../../types'
import { useMemo } from 'react'
import { buildTemplateResumeData } from '@/modules/template/ui/runtime/context/resume-data-context'
import ScaledReadonlyPreview from '@/flows/template/components/resume/scaled-readonly-preview'
import { normalizeResumePreviewData } from '../../../../utils'

export default function SharedResumePreview({
  data,
  compact,
}: {
  data: ResumePreviewData
  compact?: boolean
}) {
  const normalizedData = useMemo(
    () => buildTemplateResumeData(normalizeResumePreviewData(data)),
    [data],
  )

  return (
    <div
      className={
        compact
          ? 'mx-auto w-[70%] pt-4 has-[[role=alert]]:w-full has-[[role=alert]]:pt-0'
          : 'p-3 sm:p-4'
      }
    >
      <ScaledReadonlyPreview
        data={normalizedData}
        appearance={data}
        firstPageOnly={compact}
      />
    </div>
  )
}
