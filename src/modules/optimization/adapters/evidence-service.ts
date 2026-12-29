import { toast } from 'sonner'
import { resumeHtmlToText } from '@/lib/html/resume-text'
import { createEvidenceRecorder } from '@/modules/optimization/application/evidence'
import { updatePreparation } from '@/modules/optimization/adapters/preparation/storage'

// 离线迁移、编辑和导出必须共享同一批待补写记录。
export const {
  sectionFields,
  collectSectionEvidence,
  evidencePath,
  derivedEvidence,
  subscribeEvidence,
  getEvidenceRevision,
  flushPendingEvidence,
  recordPreparationEvidence,
  recordAppliedAiEvidence,
} = createEvidenceRecorder({
  toText: resumeHtmlToText,
  updatePreparation: (id, ownerId, update) =>
    updatePreparation(id, ownerId, update),
  onFailure: (message) => toast.error(message),
})
