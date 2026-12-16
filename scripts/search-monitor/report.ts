import { readFileSync } from 'node:fs'
import {
  canonicalMismatch,
  inspectLabel,
  rate,
  type Report,
  type Metric,
  type Period,
} from './model.ts'

const css = readFileSync(new URL('./report.css', import.meta.url), 'utf8')

const labels = {
  demo: '模拟数据 · 仅供演示',
  api: 'Google Search Console · 网页搜索',
  csv: 'Google Search Console · 本地 CSV',
  technical: '正式站技术巡检',
}

const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 })

const display = (value: number | null | undefined) =>
  value == null ? '—' : number.format(value)

function escape(text: string) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function table(headers: string[], rows: string[]) {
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

function metrics(key: string, metric?: Metric, prior?: Metric) {
  const label = '<th scope="row">' + escape(key) + '</th>'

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

const columns = ['点击', '曝光', '点击率', '平均排名']

function dates(period: Period) {
  return period.startDate + ' 至 ' + period.endDate
}

function overview(r: Report) {
  const { current, previous } = r

  if (!current) return ''

  const rows = [metrics('本期', current.total, previous?.total)]

  if (previous) rows.push(metrics('上期', previous.total))

  const scope =
    r.mode === 'csv'
      ? '总览按导出日期表汇总，平均排名按曝光量加权。网页表仅显示清单中的网址，搜索词沿用导出范围。请确认两次导出使用相同筛选条件。'
      : '范围为公开清单中的网页，按网址汇总。与 Search Console 按资源汇总的总数可能不同。'

  return (
    '<section id="overview"><h2>搜索表现</h2><p>本期 ' +
    dates(current) +
    (previous ? ' · 上期 ' + dates(previous) : '') +
    '</p>' +
    table(['周期', ...columns], rows) +
    '<p>' +
    scope +
    ' 平均排名数值越小越靠前。' +
    (previous ? '小字显示与上期的差值。' : '') +
    '破折号表示无法计算。</p></section>'
  )
}

function performance(r: Report, dimension: 'pages' | 'queries') {
  const { current, previous } = r

  if (!current) return ''

  const label = dimension === 'pages' ? '网页' : '搜索词'

  const entries = [...current[dimension]].sort(
    (a, b) => b[1].clicks - a[1].clicks || b[1].impressions - a[1].impressions,
  )

  const rows = entries
    .slice(0, 30)
    .map(([key, item]) =>
      metrics(
        dimension === 'pages' ? new URL(key).pathname : key,
        item,
        previous?.[dimension].get(key),
      ),
    )

  const note =
    dimension === 'pages'
      ? '优先复核曝光增加、点击下降的页面，检查标题和摘要是否回应了搜索意图。'
      : '搜索词受隐私过滤和返回行数限制，不能用表中各项相加代替总数。'

  return (
    '<section id="' +
    dimension +
    '"><h2>' +
    label +
    '表现</h2><p>' +
    note +
    '</p>' +
    (rows.length
      ? table([label, ...columns], rows)
      : '<p>本期没有返回' + label + '明细。</p>') +
    '<p>按本期点击量排序，最多列出 30 项。上期无对应记录时不计算变化。</p></section>'
  )
}

function indexing(r: Report) {
  const { inspections } = r

  const count = (value: string) =>
    inspections.filter((row) => row.verdict === value).length

  const rows = inspections.map((row) => {
    const mismatch = canonicalMismatch(row)

    const canonical = [
      row.googleCanonical && row.googleCanonical !== row.url
        ? 'Google 选择 ' + row.googleCanonical
        : '',
      row.userCanonical && row.userCanonical !== row.url
        ? '页面声明 ' + row.userCanonical
        : '',
    ].filter(Boolean)

    return (
      '<tr><th scope="row">' +
      escape(new URL(row.url).pathname) +
      '</th><td>' +
      inspectLabel(row) +
      '</td><td>' +
      escape(row.lastCrawlTime?.slice(0, 10) ?? '—') +
      '</td><td>' +
      escape(row.coverageState ?? '—') +
      (mismatch
        ? '<small class="down">' + escape(canonical.join(' · ')) + '</small>'
        : '') +
      '</td></tr>'
    )
  })

  const stats = rows.length
    ? '<p>清单 ' +
      r.urls.length +
      ' 页，已收录 ' +
      count('PASS') +
      ' 页，排除 ' +
      count('NEUTRAL') +
      ' 页，异常 ' +
      count('FAIL') +
      ' 页，未知或未完成 ' +
      (r.urls.length - count('PASS') - count('NEUTRAL') - count('FAIL')) +
      ' 页。</p>' +
      table(['页面', '检查结论', '抓取日期', '平台说明与规范网址差异'], rows)
    : '<p>暂无 URL 检查结果。HTTP 状态和搜索曝光都不能代替收录检查。</p>'

  return (
    '<section id="indexing"><h2>Google 收录</h2><p>站点地图 · ' +
    escape(r.sitemap ?? '未取得平台处理记录') +
    '</p>' +
    stats +
    '</section>'
  )
}

function priorities(r: Report) {
  const items = [...(r.technical ?? []), ...r.errors]

  if (r.mode === 'technical' && !r.technical?.length) return ''
  if (r.mode === 'technical')
    items.push(
      '先确认正式部署包含最新构建产物，检查静态路由顺序，再运行 pnpm seo:check。巡检通过后再提交站点地图。',
    )
  if (r.inspections.some((row) => ['FAIL', 'NEUTRAL'].includes(row.verdict)))
    items.push(
      '有页面被排除或收录异常。请先在 URL 检查中确认原因，再核对可抓取性和规范网址。',
    )
  if (r.inspections.some(canonicalMismatch))
    items.push(
      '存在规范网址差异。请在下方收录表中核对 Google 选择的网址与本站声明。',
    )
  if (r.current && !r.current.total)
    items.push('本期没有返回汇总数据，请检查日期、站点和权限。')

  for (const [key, m] of r.current?.pages ?? []) {
    const prior = r.previous?.pages.get(key)

    if (prior && m.impressions > prior.impressions && m.clicks < prior.clicks)
      items.push(
        new URL(key).pathname +
          ' 曝光增加但点击下降，请按搜索词核对标题与摘要。',
      )
  }

  return items.length
    ? '<section class="notice"><h2>需要复核</h2><ul>' +
        items.map((item) => '<li>' + escape(item) + '</li>').join('') +
        '</ul></section>'
    : ''
}

export function renderReport(r: Report) {
  const technical =
    r.technical === undefined
      ? '未运行线上巡检'
      : r.technical.length
        ? '技术巡检未通过'
        : '技术巡检通过'

  return `<!doctype html><html lang="zh-CN"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${labels[r.mode]} | GResume 搜索报告</title><style>${css}</style></head><body>
<header><div><strong>GResume</strong><span>${labels[r.mode]}</span></div></header>
<main><h1>搜索收录与效果</h1><p>${escape(r.site)} · 生成时间 ${r.created.slice(0, 16).replace('T', ' ')} UTC</p>
<p class="status">${technical} · 本地构建清单 ${r.urls.length} 页</p>
${r.current ? '<nav aria-label="报告目录"><a href="#overview">搜索表现</a><a href="#indexing">Google 收录</a><a href="#pages">网页</a><a href="#queries">搜索词</a></nav>' : ''}
${priorities(r)}${overview(r)}${indexing(r)}${performance(r, 'pages')}${performance(r, 'queries')}
<footer>本机报告 · 未返回的记录不计为零。${r.current ? '搜索统计按太平洋时间，抓取日期按 UTC 显示。' : '平台授权后可查收录，也可导入效果 CSV 查看流量。'}</footer></main></body></html>`
}
