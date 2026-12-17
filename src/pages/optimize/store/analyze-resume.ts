import type { AnalysisStatus, AtsLlmDraft } from '../types'
import {
  buildAtsAssessmentInput,
  normalizeAtsEvaluationResult,
} from '@/lib/ats'
import { parseLlmJsonObject, runAtsStructured } from '@/lib/llm'
import { createAtsConfig } from '@/lib/supabase/resume/ats'
import { buildAtsCreatePayload } from '@/lib/supabase/resume/utils'
import type { AtsResumeLabel } from '@/lib/supabase/resume/ats'
import {
  fetchResumeDataForAnalysis,
  mapDocToResumeSchema,
} from '../utils/resume-data'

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
        import('@/lib/offline-resume-manager'),
        import('@/lib/supabase/resume/form'),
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
    resume = mapDocToResumeSchema(cloud)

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
  )

  progress('saving')

  return createAtsConfig(buildAtsCreatePayload(result, resumeId))
}
