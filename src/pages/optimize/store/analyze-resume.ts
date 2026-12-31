import { normalizeResumeFormData } from '@/modules/resume/contracts/schema/normalize'
import type { AnalysisStatus, AtsLlmDraft } from '../types'
import {
  buildAtsAssessmentInput,
  normalizeAtsEvaluationResult,
} from '@/modules/optimization/domain/ats'
import {
  parseLlmJsonObject,
  runAtsStructured,
} from '@/modules/model/flows/structured'
import { createAtsConfig } from '@/modules/optimization/adapters/reports-service'
import type { ResumeReportLabel as AtsResumeLabel } from '@/modules/resume/contracts/report-projections'
import { fetchResumeDataForAnalysis } from '../utils/resume-data'

interface AnalysisRequest {
  id: string
  owner: string
  offline: boolean

  selectUploaded: (label: AtsResumeLabel) => void
  progress: (status: AnalysisStatus) => void
}

export async function analyzeResume({
  id,
  owner,
  offline,

  selectUploaded,
  progress,
}: AnalysisRequest) {
  let resumeId = id
  let resume

  if (offline) {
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
      'default',
      { forAnalysis: true, expectedOwner: owner },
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

  progress('saving')

  return createAtsConfig({ ...result, resume_id: resumeId })
}
