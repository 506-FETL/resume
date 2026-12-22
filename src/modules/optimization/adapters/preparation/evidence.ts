import { toast } from 'sonner'
import { resumeHtmlToText } from '@/modules/import/adapters/text'
import { createEvidenceRecorder } from '../../application/evidence'
import { updatePreparation } from './storage'

// 离线迁移、编辑和导出必须共享同一批待补写记录。
export const {
  plainText,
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
