import { FORM_DATA_KEYS } from '../contracts/fields'

export type ResumeSection = (typeof FORM_DATA_KEYS)[number]

export function checkedResumeSection(section: ResumeSection) {
  if (!FORM_DATA_KEYS.includes(section)) throw new Error('简历栏目无效')

  return section
}
