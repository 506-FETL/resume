import { mapSourceToPersistedSnapshot } from '@/modules/resume/domain/snapshot'
import { parseSharedTemplateDefinition } from '@/modules/template/domain/share'
import { createSubmissionMaterialReader } from '@/modules/tracker/adapters/submissions/material'

export const getJobSubmissionMaterial = createSubmissionMaterialReader({
  template: parseSharedTemplateDefinition,
  snapshot: mapSourceToPersistedSnapshot,
})

export {
  getJobSubmissionJd,
  getJobSubmission,
  listJobSubmissionRevisions,
} from '@/modules/tracker/adapters/submissions/queries'

export {
  correctJobSubmissionMaterial,
  updateJobSubmissionDetails,
} from '@/modules/tracker/adapters/submissions/commands'
