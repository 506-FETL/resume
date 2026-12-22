import type {
  ResumeSchema,
  ORDERType,
  VisibilityItemsType,
} from './schema/form'
import type { ResumeType } from './schema/resume-type'
import type {
  PersistedResumeSnapshot,
  ResumeAppearanceConfig,
  ResumeTemplateBinding,
} from './schema/persisted'

export type FormDataMap = ResumeSchema

export const FORM_DATA_KEYS = [
  'basics',
  'job_intent',
  'application_info',
  'edu_background',
  'work_experience',
  'internship_experience',
  'campus_experience',
  'project_experience',
  'skill_specialty',
  'honors_certificates',
  'self_evaluation',
  'hobbies',
] as const satisfies readonly (keyof FormDataMap)[]

export type PersistableResumeState = FormDataMap & {
  order: ORDERType[]
  visibility: Record<VisibilityItemsType, boolean>
  type: ResumeType
  templateBinding?: ResumeTemplateBinding
}

export type ResumeFormPayload = Omit<
  PersistedResumeSnapshot,
  keyof ResumeAppearanceConfig
>
