export type Metric = {
  clicks: number
  impressions: number
  position: number | null
}

export type Window = { startDate: string; endDate: string }

export type Period = Window & {
  total?: Metric
  pages: Map<string, Metric>
  queries: Map<string, Metric>
}

export type Inspection = {
  url: string
  verdict: string
  coverageState?: string
  googleCanonical?: string
  userCanonical?: string
  lastCrawlTime?: string
}

export type SearchData = {
  current?: Period
  previous?: Period
  inspections: Inspection[]
  sitemap?: string
  errors: string[]
}

export type Report = SearchData & {
  mode: 'api' | 'csv' | 'technical' | 'demo'
  site: string
  urls: string[]
  technical?: string[]
  created: string
}

export function shift(date: string, days: number) {
  const time = new Date(date + 'T00:00:00Z')

  time.setUTCDate(time.getUTCDate() + days)

  return time.toISOString().slice(0, 10)
}

export function period(endDate: string): Period {
  return {
    startDate: shift(endDate, -27),
    endDate,
    pages: new Map(),
    queries: new Map(),
  }
}

export function rate(metric: Metric) {
  return metric.impressions ? metric.clicks / metric.impressions : null
}

export function inspectLabel(row: Inspection) {
  switch (row.verdict) {
    case 'PASS':
      return '已收录'
    case 'NEUTRAL':
      return '已排除'
    case 'FAIL':
      return '收录异常'
    case 'ERROR':
      return '检查失败'
    default:
      return '未知'
  }
}

export function canonicalMismatch(row: Inspection) {
  return Boolean(
    (row.googleCanonical && row.googleCanonical !== row.url) ||
    (row.userCanonical && row.userCanonical !== row.url),
  )
}
