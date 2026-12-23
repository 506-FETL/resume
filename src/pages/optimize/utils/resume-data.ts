import type { ResumeSchema } from '@/modules/resume/contracts/schema/form'
import {
  isCloudResumeId,
  ResumeNotFoundError,
} from '@/modules/resume/contracts/identity'
import {
  RESUME_FORM_DEFAULTS,
  normalizeResumeFormData,
} from '@/modules/resume/contracts/schema/normalize'
import { readOwnedResumeForm } from '@/composition/resume/content/owned-content'
import { getCurrentUser } from '@/composition/identity/session'

export function sanitizeDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeDeep(item)) as T
  }
  if (value && typeof value === 'object') {
    const result: Record<string, unknown> = {}

    Object.entries(value as Record<string, unknown>).forEach(([key, val]) => {
      if (val === undefined) return

      result[key] = sanitizeDeep(val)
    })

    return result as T
  }

  return value
}

export function mapDocToResumeSchema(
  doc: Record<string, unknown> | null | undefined,
): ResumeSchema {
  const source = doc as Record<string, any> | undefined

  const getVal = <T>(key: string, defaultVal: T, legacyKey?: string) => {
    const val =
      source?.[key] ??
      (legacyKey ? source?.[legacyKey] : undefined) ??
      defaultVal

    return sanitizeDeep(val as T)
  }

  return normalizeResumeFormData({
    basics: getVal('basics', RESUME_FORM_DEFAULTS.basics),
    job_intent: getVal(
      'job_intent',
      RESUME_FORM_DEFAULTS.job_intent,
      'jobIntent',
    ),
    application_info: getVal(
      'application_info',
      RESUME_FORM_DEFAULTS.application_info,
      'applicationInfo',
    ),
    edu_background: getVal(
      'edu_background',
      RESUME_FORM_DEFAULTS.edu_background,
      'eduBackground',
    ),
    work_experience: getVal(
      'work_experience',
      RESUME_FORM_DEFAULTS.work_experience,
      'workExperience',
    ),
    internship_experience: getVal(
      'internship_experience',
      RESUME_FORM_DEFAULTS.internship_experience,
      'internshipExperience',
    ),
    campus_experience: getVal(
      'campus_experience',
      RESUME_FORM_DEFAULTS.campus_experience,
      'campusExperience',
    ),
    project_experience: getVal(
      'project_experience',
      RESUME_FORM_DEFAULTS.project_experience,
      'projectExperience',
    ),
    skill_specialty: getVal(
      'skill_specialty',
      RESUME_FORM_DEFAULTS.skill_specialty,
      'skillSpecialty',
    ),
    honors_certificates: getVal(
      'honors_certificates',
      RESUME_FORM_DEFAULTS.honors_certificates,
      'honorsCertificates',
    ),
    self_evaluation: getVal(
      'self_evaluation',
      RESUME_FORM_DEFAULTS.self_evaluation,
      'selfEvaluation',
    ),
    hobbies: getVal('hobbies', RESUME_FORM_DEFAULTS.hobbies),
  })
}

export async function fetchResumeDataForAnalysis(
  id: string,
  isOffline: boolean,
): Promise<ResumeSchema> {
  if (isOffline) {
    const { readStoredResume } =
      await import('@/composition/resume/offline/local-availability')

    const offlineResume = await readStoredResume(id)

    if (!offlineResume) {
      throw new Error('离线简历不存在')
    }

    return mapDocToResumeSchema(offlineResume.data)
  }

  if (!isCloudResumeId(id)) throw new ResumeNotFoundError()

  const user = await getCurrentUser()

  if (!user) throw new Error('用户未登录')

  const onlineResume = await readOwnedResumeForm(id, user.id)

  return mapDocToResumeSchema(onlineResume)
}
