import { rate, type Metric } from './model.ts'

const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 })

const display = (value: number | null | undefined) =>
  value == null ? '—' : number.format(value)

export function escape(text: string) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

export function table(headers: string[], rows: string[]) {
  return (
    '<div class="scroll" tabindex="0"><table><thead><tr>' +
    headers.map((label) => '<th scope="col">' + label + '</th>').join('') +
    '</tr></thead><tbody>' +
    rows.join('') +
    '</tbody></table></div>'
  )
}

function percent(metric: Metric) {
  const ctr = rate(metric)

  return ctr === null ? '—' : display(100 * ctr) + '%'
}

function change(
  now: number | null,
  prior?: number | null,
  unit = '',
  inverse = false,
) {
  if (now == null || prior == null) return ''

  const delta = Number((now - prior).toFixed(2))

  const tone =
    delta === 0 ? 'flat' : (inverse ? delta < 0 : delta > 0) ? 'up' : 'down'

  return (
    '<small class="' +
    tone +
    '">' +
    (delta > 0 ? '+' : '') +
    display(delta) +
    unit +
    '</small>'
  )
}

function point(metric?: Metric) {
  const ctr = metric ? rate(metric) : null

  return ctr === null ? null : 100 * ctr
}

export function metrics(
  key: string,
  metric?: Metric,
  prior?: Metric,
  detail?: string,
) {
  const label =
    '<th scope="row">' +
    escape(key) +
    (detail ? '<small>' + escape(detail) + '</small>' : '') +
    '</th>'

  if (!metric) return '<tr>' + label + '<td colspan="4">未返回数据</td></tr>'

  const values = [
    display(metric.clicks) + change(metric.clicks, prior?.clicks),
    display(metric.impressions) +
      change(metric.impressions, prior?.impressions),
    percent(metric) + change(point(metric), point(prior), ' 个百分点'),
    display(metric.position) +
      change(metric.position, prior?.position, '', true),
  ]

  return (
    '<tr>' +
    label +
    values
      .map((v, i) => '<td data-label="' + columns[i] + '">' + v + '</td>')
      .join('') +
    '</tr>'
  )
}

export const columns = ['点击', '曝光', '点击率', '平均排名']
