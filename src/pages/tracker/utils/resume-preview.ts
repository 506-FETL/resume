import type { ResumePreviewData } from '../components/drawer/types'
import type { TemplateResumeDataInput } from '@/modules/template/ui/runtime/context/resume-data-context'
import { RESUME_FORM_DEFAULTS } from '@/modules/resume/contracts/schema/normalize'
import { DEFAULT_ORDER } from '@/modules/resume/contracts/fields'
import { DEFAULT_VISIBILITY } from '@/modules/resume/contracts/schema/visibility'
import {
  migrateOrder,
  migrateVisibility,
} from '@/modules/resume/contracts/schema/legacy-fields'
import { normalizeResumeType } from '@/modules/resume/contracts/schema/resume-type'
import { resolveResumeTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'

// 将 Supabase snake_case 字段转换为 camelCase
export function mapSnakeToCamel(data: any): any {
  if (!data) return null

  return {
    type: data.type,
    basics: data.basics,
    jobIntent: data.jobIntent || data.job_intent,
    eduBackground: data.eduBackground || data.edu_background,
    workExperience: data.workExperience || data.work_experience,
    internshipExperience:
      data.internshipExperience || data.internship_experience,
    campusExperience: data.campusExperience || data.campus_experience,
    projectExperience: data.projectExperience || data.project_experience,
    skillSpecialty: data.skillSpecialty || data.skill_specialty,
    honorsCertificates: data.honorsCertificates || data.honors_certificates,
    selfEvaluation: data.selfEvaluation || data.self_evaluation,
    hobbies: data.hobbies,
    applicationInfo: data.applicationInfo || data.application_info,
    order: data.order,
    visibility: data.visibility,
  }
}

// 兼容旧调用点；完整职位转换应直接使用 transitionJobWorkflow。
export function normalizeResumePreviewData(
  data: ResumePreviewData,
): TemplateResumeDataInput {
  const type = normalizeResumeType(data.type)

  return {
    basics: data.basics ?? RESUME_FORM_DEFAULTS.basics,
    job_intent: data.job_intent ?? RESUME_FORM_DEFAULTS.job_intent,
    application_info:
      data.application_info ?? RESUME_FORM_DEFAULTS.application_info,
    edu_background: data.edu_background ?? RESUME_FORM_DEFAULTS.edu_background,
    work_experience:
      data.work_experience ?? RESUME_FORM_DEFAULTS.work_experience,
    internship_experience:
      data.internship_experience ?? RESUME_FORM_DEFAULTS.internship_experience,
    campus_experience:
      data.campus_experience ?? RESUME_FORM_DEFAULTS.campus_experience,
    project_experience:
      data.project_experience ?? RESUME_FORM_DEFAULTS.project_experience,
    skill_specialty:
      data.skill_specialty ?? RESUME_FORM_DEFAULTS.skill_specialty,
    honors_certificates:
      data.honors_certificates ?? RESUME_FORM_DEFAULTS.honors_certificates,
    self_evaluation:
      data.self_evaluation ?? RESUME_FORM_DEFAULTS.self_evaluation,
    hobbies: data.hobbies ?? RESUME_FORM_DEFAULTS.hobbies,
    order: migrateOrder(data.order ?? DEFAULT_ORDER),
    visibility: migrateVisibility(data.visibility ?? DEFAULT_VISIBILITY),
    type,
    templateBinding: resolveResumeTemplateBinding(data.template_binding),
  }
}
