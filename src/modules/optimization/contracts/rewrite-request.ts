export type RewriteSectionKey =
  | 'work_experience'
  | 'project_experience'
  | 'internship_experience'
  | 'campus_experience'
  | 'edu_background'
  | 'self_evaluation'
  | 'honors_certificates'
  | 'hobbies'
  | 'skill_specialty'

export interface RewriteFieldContext {
  sectionKey: RewriteSectionKey
  fieldLabel: string
  jobIntent?: string
}
