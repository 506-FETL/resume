export function parseSalaryRange(salary?: string | null) {
  const value = salary?.trim()
  const upper = value?.match(/^≤\s*(\d+(?:\.\d+)?)\s*k$/i)

  const range = value?.match(
    /^(\d+(?:\.\d+)?)\s*(?:k?\s*[-–—~～至]\s*(\d+(?:\.\d+)?)\s*)?k/i,
  )

  return {
    salaryMin: range?.[1] ?? '',
    salaryMax: upper?.[1] ?? range?.[2] ?? '',
  }
}

interface SalaryRange {
  salaryMin: string
  salaryMax: string
}

export function salaryRangeError({
  salaryMin: min,
  salaryMax: max,
}: SalaryRange) {
  if ([min, max].some((value) => value && !/^\d+(?:\.\d+)?$/.test(value)))
    return '薪资请填写非负整数或小数'
  if (min && max && Number(min) > Number(max)) return '最低薪资不能高于最高薪资'

  return null
}

export function formatSalaryRange({
  salaryMin: min,
  salaryMax: max,
}: SalaryRange) {
  if (!min) return max ? `≤${max}K` : null

  return max ? `${min}K-${max}K` : `${min}K`
}
