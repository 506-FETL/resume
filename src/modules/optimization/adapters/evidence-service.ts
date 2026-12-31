import { toast } from 'sonner'
import { resumeHtmlToText } from '@/lib/html/resume-text'
import { createEvidenceRecorder } from '@/modules/optimization/application/evidence'
import { updatePreparation } from '@/modules/optimization/adapters/preparation/storage'

export const {
  sectionFields,
  collectSectionEvidence,
  evidencePath,
  derivedEvidence,
  recordPreparationEvidence,
  recordAppliedAiEvidence,
} = createEvidenceRecorder({
  toText: resumeHtmlToText,
  updatePreparation,
  onFailure: (message) => toast.error(message),
})
