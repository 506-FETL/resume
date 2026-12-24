import { normalizeResumeFormData } from '@/modules/resume/contracts/schema/normalize'
import type { AnalysisStatus, AtsLlmDraft } from '../types'
import {
  buildAtsAssessmentInput,
  normalizeAtsEvaluationResult,
} from '@/modules/optimization/domain/ats'
import { parseLlmJsonObject, runAtsStructured } from '@/flows/model/structured'
import { createAtsConfig } from '@/composition/optimization/reports'
import { buildAtsCreatePayload } from '@/composition/optimization/reports'
import type { ResumeReportLabel as AtsResumeLabel } from '@/modules/resume/contracts/report-projections'
import { fetchResumeDataForAnalysis } from '../utils/resume-data'

interface AnalysisRequest {
  id: string
  owner: string
  offline: boolean
  isCurrent: () => boolean
  selectUploaded: (label: AtsResumeLabel) => void
  progress: (status: AnalysisStatus) => void
}

export async function analyzeResume({
  id,
  owner,
  offline,
  isCurrent,
  selectUploaded,
  progress,
}: AnalysisRequest) {
  let resumeId = id
  let resume

  if (offline) {
    const [{ getOfflineResumeById }, { uploadOfflineResumeToCloud }] =
      await Promise.all([
        import('@/composition/library/local-documents'),
        import('@/composition/resume/content/cloud-changes'),
      ])

    const local = await getOfflineResumeById(id)

    if (!isCurrent()) return
    if (!local) throw new Error('本地简历不存在')

    const cloud = await uploadOfflineResumeToCloud(
      local.data,
      {
        display_name: local.display_name,
        description: '从本地上传的简历',
      },
      'default',
      { forAnalysis: true, expectedOwner: owner },
    )

    if (!isCurrent()) return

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

  if (!isCurrent()) return

  const assessment = buildAtsAssessmentInput(resume)

  progress('sending')

  let stage: AnalysisStatus = 'sending'

  const { content } = await runAtsStructured(assessment, ({ content }) => {
    const next = content ? 'generating' : 'thinking'

    if (!isCurrent() || next === stage) return

    stage = next
    progress(next)
  })

  if (!isCurrent()) return

  const result = normalizeAtsEvaluationResult(
    parseLlmJsonObject<AtsLlmDraft>(content),
    assessment,
    new Date().toISOString(),
  )

  progress('saving')

  return createAtsConfig(buildAtsCreatePayload(result, resumeId))
}
