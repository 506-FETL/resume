import type {
  SubmissionTarget,
  SubmissionMaterialKind,
} from '../contracts/submissions'
import { correctJobSubmissionMaterial } from '../adapters/material-service'
import useTrackerStore from '../store'
import {
  createTrackerAccountGuard,
  getTrackerAccountScope,
} from '../store/account-scope'

export interface SubmissionDraft {
  kind: SubmissionMaterialKind
  resumeId: string
  versionId: string
  file?: File
  date: string
  channel: string
  note: string
  reason: string
}

function materialOf(draft: SubmissionDraft) {
  if (draft.kind === 'platform') {
    if (!draft.resumeId) return '请选择一份已保存的简历'

    const material = {
      materialKind: draft.kind,
      resumeId: draft.resumeId,
    } as const

    if (!draft.versionId) return material

    const versionId = Number(draft.versionId)

    if (!Number.isSafeInteger(versionId) || versionId <= 0)
      return '简历版本无效，请重新选择。'

    return { ...material, versionId }
  }
  if (draft.kind === 'file') {
    if (!draft.file) return '请选择 PDF 或 DOCX 原件'

    return { materialKind: draft.kind, file: draft.file } as const
  }

  return { materialKind: 'pending' } as const
}

export async function saveSubmission(
  { jobId, requestId, correctingRecord }: SubmissionTarget,
  draft: SubmissionDraft,
) {
  const material = materialOf(draft)

  if (typeof material === 'string') throw new Error(material)

  const scope = getTrackerAccountScope()
  const guard = createTrackerAccountGuard(scope)
  const store = useTrackerStore.getState()
  let saved

  if (correctingRecord) {
    if (material.materialKind === 'pending')
      throw new Error('请选择更正后的原件')

    saved = await correctJobSubmissionMaterial(
      correctingRecord.id,
      {
        ...material,
        jobId,
        reason: draft.reason.trim(),
      },
      guard,
    )
  } else {
    saved = await store.recordSubmission({
      ...material,
      jobId,
      id: requestId,
      submittedOn: draft.date || null,
      channel: draft.channel.trim() || null,
      note: draft.note.trim() || null,
    })
  }

  guard(saved.user_id)
  store.notifySubmissionChanged(saved)
}
