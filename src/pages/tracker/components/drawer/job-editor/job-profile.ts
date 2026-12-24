import type { ExtractedJobProfile } from '@/modules/tracker/contracts/reads'
import type { AddJobFormData } from '@/modules/tracker/contracts/jobs'

export function jobSalary({ salary, salaryMin, salaryMax }: AddJobFormData) {
  if (salary !== undefined) return salary
  if (!salaryMin) return ''

  return salaryMax ? `${salaryMin}K-${salaryMax}K` : `${salaryMin}K`
}

export function salaryParts(value: string) {
  const match = value
    .trim()
    .match(
      /^(?:(\d+(?:\.\d+)?)\s*[kK]?\s*[-~～至–—]\s*)?(\d+(?:\.\d+)?)\s*[kK]$/,
    )

  return {
    salaryMin: match?.[1] ?? match?.[2] ?? '',
    salaryMax: match?.[1] ? match[2] : '',
  }
}

export function fillJobProfile(
  current: AddJobFormData,
  profile: ExtractedJobProfile,
  edited: (key: keyof AddJobFormData) => boolean,
) {
  const next = { ...current }

  const fields = {
    company: profile.company,
    position: profile.position,
    location: profile.location,
    source: profile.source,
    recruitment_batch: current.jd_text.match(
      /^[^\S\r\n]*(?:招聘批次|批次)[：:](.+)$/m,
    )?.[1],
    job_url: current.jd_text.match(
      /^[^\S\r\n]*(?:职位链接|链接)[：:][^\S\r\n]*(https?:\/\/\S+)/m,
    )?.[1],
  }

  for (const key of Object.keys(fields) as (keyof typeof fields)[]) {
    const value = fields[key]?.trim()

    if (value && !current[key].trim() && !edited(key)) next[key] = value
  }

  if (
    !jobSalary(current).trim() &&
    !current.salaryMax &&
    profile.salary?.trim() &&
    !edited('salary') &&
    !edited('salaryMin') &&
    !edited('salaryMax')
  ) {
    next.salary = profile.salary.trim()
    Object.assign(next, salaryParts(next.salary))
  }

  return next
}
