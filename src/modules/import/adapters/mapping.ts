import {
  mergeImportMapping as merge,
  hasResumeContent as hasContent,
} from '../domain/mapping'
import { resumeHtmlToText } from './text'

export const mergeImportMapping = merge.bind(null, resumeHtmlToText, () =>
  crypto.randomUUID(),
)

export const hasResumeContent = hasContent.bind(null, resumeHtmlToText)
