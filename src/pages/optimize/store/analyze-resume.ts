import { normalizeResumeFormData } from '@/modules/resume/contracts/schema/normalize'
import type { AnalysisStatus, AtsLlmDraft, PendingAtsReport } from '../types'
import isEqual from 'es-toolkit/compat/isEqual'
import {
  buildAtsAssessmentInput,
  normalizeAtsEvaluationResult,
} from '@/modules/optimization/domain/ats'
import {
  parseLlmJsonObject,
  runAtsStructured,
} from '@/modules/model/flows/structured'
import {
  createAtsConfig,
  findSavedAtsReport,
} from '@/modules/optimization/adapters/reports-service'
import type { ResumeReportLabel as AtsResumeLabel } from '@/modules/resume/contracts/report-projections'
import { fetchResumeDataForAnalysis } from '../utils/resume-data'

interface AnalysisRequest {
  id: string
  owner: string
  uploadId?: (revision: string) => string
  pending?: PendingAtsReport
  selectUploaded: (label: AtsResumeLabel) => void
  progress: (status: AnalysisStatus, pending?: PendingAtsReport) => void
}

export async function analyzeResume({
  id,
  owner,
  uploadId,
  pending,
  selectUploaded,
  progress,
}: AnalysisRequest) {
  if (pending) {
    const { payload, assessment } = pending
    const saved = await findSavedAtsReport(id, payload.meta.requestId)

    if (saved) return saved

    const current = await fetchResumeDataForAnalysis(id, false)

    if (!isEqual(assessment, buildAtsAssessmentInput(current)))
      return 'changed' as const

    return createAtsConfig(payload)
  }

  let resumeId = id
  let resume

  if (uploadId) {
    const [{ getOfflineResumeById }, { uploadOfflineResumeToCloud }] =
      await Promise.all([
        import('@/modules/resume/library/adapters/local-documents'),
        import('@/modules/resume/adapters/supabase/form'),
      ])

    const local = await getOfflineResumeById(id)

    if (!local) throw new Error('本地简历不存在')

    const cloud = await uploadOfflineResumeToCloud(
      local.data,
      {
        display_name: local.display_name,
        description: '从本地上传的简历',
      },
      local.type,
      {
        forAnalysis: true,
        expectedOwner: owner,
        resumeId: uploadId(local.updated_at || local.created_at),
      },
    )

    resumeId = cloud.resume_id
    resume = normalizeResumeFormData(cloud)

    selectUploaded({
      resume_id: cloud.resume_id,
      display_name: cloud.display_name,
      updated_at: cloud.updated_at,
    })

    progress('fetching')
  } else {
    resume = await fetchResumeDataForAnalysis(id, false)
  }

  const assessment = buildAtsAssessmentInput(resume)

  progress('sending')

  let stage: AnalysisStatus = 'sending'

  const { content } = await runAtsStructured(assessment, ({ content }) => {
    const next = content ? 'generating' : 'thinking'

    if (next === stage) return

    stage = next
    progress(next)
  })

  const result = normalizeAtsEvaluationResult(
    parseLlmJsonObject<AtsLlmDraft>(content),
    assessment,
    new Date().toISOString(),
  )

  const payload = {
    ...result,
    meta: { ...result.meta, requestId: crypto.randomUUID() },
    resume_id: resumeId,
  }

  progress('saving', { owner, assessment, payload })

  return createAtsConfig(payload)
}
