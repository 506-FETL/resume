import { z } from 'zod'
import { applicationInfoForm } from './identity/applicationInfo'
import { basicsSchema } from './identity/basic'
import { campusExperienceFormSchema } from './experience/campusExperience'
import { eduBackgroundFormSchema } from './experience/eduBackground'
import { hobbiesFormSchema } from './qualifications/hobbies'
import { honorsCertificatesFormSchema } from './qualifications/honorsCertificates'
import { internshipExperienceFormSchema } from './experience/internshipExperience'
import { jobIntentFormSchema } from './identity/jobIntent'
import { projectExperienceFormSchema } from './experience/projectExperience'
import { selfEvaluationFormSchema } from './qualifications/selfEvaluation'
import { skillSpecialtyFormSchema } from './qualifications/skillSpecialty'
import { workExperienceFormSchema } from './experience/workExperience'

export const resumeSchema = z.object({
  basics: basicsSchema,
  job_intent: jobIntentFormSchema,
  application_info: applicationInfoForm,
  edu_background: eduBackgroundFormSchema,
  work_experience: workExperienceFormSchema,
  internship_experience: internshipExperienceFormSchema,
  campus_experience: campusExperienceFormSchema,
  project_experience: projectExperienceFormSchema,
  skill_specialty: skillSpecialtyFormSchema,
  honors_certificates: honorsCertificatesFormSchema,
  self_evaluation: selfEvaluationFormSchema,
  hobbies: hobbiesFormSchema,
})

export type ResumeSchema = z.infer<typeof resumeSchema>
