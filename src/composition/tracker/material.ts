import { mapSourceToPersistedSnapshot } from '@/modules/resume/public/snapshots'
import { parseSharedTemplateDefinition } from '@/modules/template/public/published'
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
