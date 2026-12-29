import {
  hasResumeContent,
  mergeImportMapping,
} from '@/modules/import/application/mapping-service'
import { classifyResumeText } from '@/modules/import/adapters/classification'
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
