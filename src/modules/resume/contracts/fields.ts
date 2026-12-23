import type { ResumeSchema } from './schema/form'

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

// satisfies 拒绝未知栏目，泛型约束检查是否漏掉表单新增的栏目。
type ListedSection<Key extends (typeof FORM_DATA_KEYS)[number]> = Key

export type ORDERType = ListedSection<keyof FormDataMap>

export type VisibilityItemsType = Exclude<ORDERType, 'basics'>

export const DEFAULT_ORDER: ORDERType[] = [...FORM_DATA_KEYS]
