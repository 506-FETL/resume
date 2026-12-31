import type { ORDERType } from '../fields'
import { DEFAULT_VISIBILITY, type VisibilityFormType } from './visibility'

/** camelCase → snake_case 映射，用于迁移旧 order/visibility 中的值 */
export const LEGACY_KEY_MAP: Record<string, string> = {
  jobIntent: 'job_intent',
  applicationInfo: 'application_info',
  eduBackground: 'edu_background',
  workExperience: 'work_experience',
  internshipExperience: 'internship_experience',
  campusExperience: 'campus_experience',
  projectExperience: 'project_experience',
  skillSpecialty: 'skill_specialty',
  honorsCertificates: 'honors_certificates',
  selfEvaluation: 'self_evaluation',
}

const legacyNames = new Map(
  Object.entries(LEGACY_KEY_MAP).map(([legacy, key]) => [key, legacy] as const),
)

export function readSectionValue(
  source: Record<string, unknown> | undefined,
  key: string,
) {
  const legacy = legacyNames.get(key)

  return source?.[key] ?? (legacy ? source?.[legacy] : undefined)
}

/** 将 order 数组中的旧 camelCase 值迁移为 snake_case */
export function migrateOrder(order: string[]): ORDERType[] {
  return order.map((key) => (LEGACY_KEY_MAP[key] ?? key) as ORDERType)
}

/** 将 visibility 对象中的旧 camelCase 键迁移为 snake_case */
export function migrateVisibility(
  visibility?: Partial<Record<string, boolean>> | null,
): VisibilityFormType {
  const result: VisibilityFormType = { ...DEFAULT_VISIBILITY }

  if (!visibility) {
    return result
  }

  for (const [key, value] of Object.entries(visibility)) {
    const normalizedKey = LEGACY_KEY_MAP[key] ?? key

    if (key !== normalizedKey && typeof visibility[normalizedKey] === 'boolean')
      continue

    if (normalizedKey in result && typeof value === 'boolean') {
      result[normalizedKey as keyof VisibilityFormType] = value
    }
  }

  return result
}
