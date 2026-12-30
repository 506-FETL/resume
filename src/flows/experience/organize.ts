import {
  hasResumeContent,
  mergeImportMapping,
} from '@/composition/import/mapping'
import { classifyResumeText } from '@/modules/import/public/files'
import {
  createResumeOrganizer,
  needsImportHelp as needsHelp,
} from '@/modules/import/application/organize'

export type { ImportStage } from '@/modules/import/application/organize'

export const needsImportHelp = needsHelp.bind(null, hasResumeContent)

export const organizeResumeText = createResumeOrganizer(
  { hasResumeContent, mergeImportMapping },
  classifyResumeText,
)
