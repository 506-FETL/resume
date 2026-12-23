import { ResumeCommentClient } from '@/modules/review/adapters/api/client'
import { bindOwnerDocumentSync } from '@/modules/review/application/working-document'

export const syncOwnerWorkingDocument = bindOwnerDocumentSync(
  (resumeId) => new ResumeCommentClient({ kind: 'owner', resumeId }),
)
