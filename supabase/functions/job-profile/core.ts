export const JOB_PROFILE_LIMITS = {
  company: 200,
  position: 200,
  location: 200,
  salary: 200,
  source: 2000,
} as const

export type JobProfile = Record<keyof typeof JOB_PROFILE_LIMITS, string | null>

function normalizeSalary(value: string) {
  return value
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[–—~～至]/g, '-')
}

export function validateJobProfile(value: unknown, text: string): JobProfile {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('识别结果无效')

  const record = value as Record<string, unknown>
  const profile = {} as JobProfile

  for (const [key, limit] of Object.entries(JOB_PROFILE_LIMITS)) {
    const raw = record[key]
    const field = typeof raw === 'string' ? raw.trim() : ''

    const match =
      key === 'salary'
        ? normalizeSalary(text).includes(normalizeSalary(field))
        : text.includes(field)

    profile[key as keyof JobProfile] =
      field && field.length <= limit && match ? field : null
  }

  return profile
}
