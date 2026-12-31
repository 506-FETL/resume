import type { ResumeSchema } from './schema/form'

export type FormDataMap = ResumeSchema

export type ORDERType = keyof FormDataMap

export type VisibilityItemsType = Exclude<ORDERType, 'basics'>

// 栏目顺序也是新简历的默认顺序。
export const SECTION_LABELS = {
  basics: '基本信息',
  job_intent: '求职意向',
  application_info: '报考信息',
  edu_background: '教育背景',
  work_experience: '工作经历',
  internship_experience: '实习经历',
  campus_experience: '校园经历',
  project_experience: '项目经历',
  skill_specialty: '技能特长',
  honors_certificates: '荣誉证书',
  self_evaluation: '自我评价',
  hobbies: '兴趣爱好',
} satisfies Record<ORDERType, string>

export const FORM_DATA_KEYS = Object.keys(
  SECTION_LABELS,
) as readonly ORDERType[]

export const DEFAULT_ORDER: ORDERType[] = [...FORM_DATA_KEYS]

export function getSectionLabel(key: string) {
  return Object.hasOwn(SECTION_LABELS, key)
    ? SECTION_LABELS[key as ORDERType]
    : key
}
