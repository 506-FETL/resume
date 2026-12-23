import {
  hasResumeContent,
  mergeImportMapping,
} from '@/composition/import/mapping'
import {
  createResumeOrganizer,
  needsImportHelp as needsHelp,
} from '@/modules/import/application/organize'
import { classifyResumeText } from '@/composition/import/classification'

export type { ImportStage } from '@/modules/import/application/organize'

export const needsImportHelp = needsHelp.bind(null, hasResumeContent)

export const organizeResumeText = createResumeOrganizer(
  { hasResumeContent, mergeImportMapping },
  classifyResumeText,
)
