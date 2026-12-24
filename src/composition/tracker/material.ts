import { mapSourceToPersistedSnapshot } from '@/composition/resume/content/snapshot'
import { parseSharedTemplateDefinition } from '@/composition/template/published'
import { createSubmissionMaterialReader } from '@/modules/tracker/adapters/submissions/material'

export const getJobSubmissionMaterial = createSubmissionMaterialReader({
  template: parseSharedTemplateDefinition,
  snapshot: mapSourceToPersistedSnapshot,
})
