import { mergeImportMapping as merge } from '@/modules/import/domain/mapping/merge-mapping'
import { hasResumeContent as hasContent } from '@/modules/import/domain/mapping/source-fields'
import { resumeHtmlToText } from '@/lib/html/resume-text'

export const mergeImportMapping = merge.bind(null, resumeHtmlToText, () =>
  crypto.randomUUID(),
)

export const hasResumeContent = hasContent.bind(null, resumeHtmlToText)
