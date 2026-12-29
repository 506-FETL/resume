import { mapSourceToPersistedSnapshot } from '@/modules/resume/domain/snapshot'
import { parseSharedTemplateDefinition } from '@/modules/template/domain/share'
import { createSubmissionMaterialReader } from '@/modules/tracker/adapters/submissions/material'

export const getJobSubmissionMaterial = createSubmissionMaterialReader({
  template: parseSharedTemplateDefinition,
  snapshot: mapSourceToPersistedSnapshot,
})

export {
  getJobSubmissionJd,
  getJobSubmissionState,
  listJobSubmissionRevisions,
  listJobSubmissions,
} from '@/modules/tracker/adapters/submissions/queries'

export {
  correctJobSubmissionMaterial,
  resolveJobSubmission,
  updateJobSubmissionDetails,
} from '@/modules/tracker/adapters/submissions/commands'
