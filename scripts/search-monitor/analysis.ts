import { inspectLabel, type Period, type Report } from './model.ts'
import { columns, escape, metrics, table } from './table.ts'

const labels: Record<string, string> = {
  MOBILE: '移动设备',
  DESKTOP: '桌面设备',
  TABLET: '平板电脑',
  CHN: '中国',
  USA: '美国',
  SGP: '新加坡',
  JPN: '日本',
  CAN: '加拿大',
  GBR: '英国',
  AUS: '澳大利亚',
}

export function isBrand(query: string) {
  return /(?:^|[^a-z0-9])(?:g|506)[\s-]*resume(?:$|[^a-z0-9])/i.test(
    query.normalize('NFKC'),
  )
}

function queryGroup(period: Period | undefined, brand: boolean) {
  if (!period?.queries.size) return

  const entries = [...period.queries].filter(([key]) => isBrand(key) === brand)

  if (!entries.length) return

  let clicks = 0
  let impressions = 0
  let weighted = 0
  let known = true

  for (const [, metric] of entries) {
    clicks += metric.clicks
    impressions += metric.impressions

    if (metric.impressions && metric.position === null) known = false

    weighted += (metric.position ?? 0) * metric.impressions
  }

  return {
    clicks,
    impressions,
    position: known && impressions ? weighted / impressions : null,
    count: entries.length,
  }
}

function brandSummary(current: Period, previous?: Period) {
  const groups = [false, true].map((brand) => {
    const group = queryGroup(current, brand)

    return metrics(
      brand ? '品牌词' : '非品牌词',
      group,
      queryGroup(previous, brand),
      group ? group.count + ' 个词' : undefined,
    )
  })

  return (
    '<section id="brand"><h2>品牌词与非品牌词</h2><p>仅统计已返回的搜索词，按是否含 GResume 或 506resume 分组。隐藏和截断的词不参与汇总。</p>' +
    table(['搜索词分组', ...columns], groups) +
    '</section>'
  )
}

function landingPages(current: Period, previous?: Period) {
  const title = '<section id="landing"><h2>搜索词与落地页</h2>'

  if (!current.pairs)
    return (
      title +
      '<p>未取得网页与搜索词的联合数据。单独的网页表和查询表无法确定对应关系。</p></section>'
    )
  if (!current.pairs.size)
    return title + '<p>本期未返回联合记录。</p></section>'

  const entries = [...current.pairs]
    .flatMap(([page, queries]) =>
      [...queries].map(([query, item]) => ({
        page,
        query,
        item,
        prior: previous?.pairs?.get(page)?.get(query),
      })),
    )
    .sort(
      (a, b) =>
        b.item.impressions - a.item.impressions ||
        b.item.clicks - a.item.clicks,
    )

  const first: string[] = []
  const other: string[] = []

  for (const { page, query, item, prior } of entries) {
    const position = item.position

    const featured =
      !isBrand(query) &&
      item.impressions > 0 &&
      position !== null &&
      position >= 4 &&
      position <= 20

    const rows = featured ? first : other

    rows.push(metrics(query, item, prior, new URL(page).pathname))
  }

  const headings = ['搜索词 / 落地页', ...columns]

  return (
    title +
    '<p>按曝光排序，只比较两期相同的搜索词和网址。平台可能省略部分记录。</p>' +
    '<div id="opportunities"><h3>非品牌词 · 平均排名 4 至 20</h3>' +
    (first.length
      ? table(headings, first)
      : '<p>本期返回的组合中没有符合条件的记录。</p>') +
    '</div>' +
    (other.length
      ? '<details><summary>其他组合（' +
        other.length +
        '）</summary>' +
        table(headings, other) +
        '</details>'
      : '') +
    '</section>'
  )
}

function segments(
  current: Period,
  previous: Period | undefined,
  dimension: 'devices' | 'countries',
) {
  const title = dimension === 'devices' ? '设备' : '国家或地区'

  const items = [...current[dimension]].sort(
    (a, b) => b[1].impressions - a[1].impressions,
  )

  const rows = items.map(([key, item]) =>
    metrics(
      labels[key.toUpperCase()] ?? key,
      item,
      previous?.[dimension].get(key),
    ),
  )

  return (
    '<h3>' +
    title +
    '</h3>' +
    (rows.length
      ? table([title, ...columns], rows)
      : '<p>未取得' + title + '明细。</p>')
  )
}

export function breakdown({ current, previous }: Report) {
  if (!current) return ''

  return (
    landingPages(current, previous) +
    brandSummary(current, previous) +
    '<section id="segments"><h2>设备与地区</h2>' +
    segments(current, previous, 'devices') +
    segments(current, previous, 'countries') +
    '</section>'
  )
}

function pageGroup(url: string) {
  const section = new URL(url).pathname.split('/')[1]

  switch (section) {
    case '':
      return '首页'
    case 'resume-templates':
      return '简历模板'
    case 'resume-examples':
      return '岗位范例'
    case 'resume-writing':
      return '写作指南'
    case 'ai-resume-optimization':
      return 'AI 优化'
    case 'jd-match':
    case 'resume-checker':
      return '简历工具'
    default:
      return '其他公开页'
  }
}

export function coverage(report: Report) {
  const results = new Map(
    report.inspections.map((row) => [row.url, inspectLabel(row)]),
  )

  const groups = new Map<string, string[]>()

  for (const url of report.urls) {
    const key = pageGroup(url)
    const rows = groups.get(key) ?? []

    rows.push(results.get(url) ?? '未知')
    groups.set(key, rows)
  }

  const headers = ['清单', '已收录', '尚未识别', '排除', '异常', '未确认']

  groups.set('全部', [...groups.values()].flat())

  const rows = [...groups].map(([key, values]) => {
    const count = (label: string) => values.filter((s) => s === label).length
    const indexed = count('已收录')
    const unseen = count('尚未识别')
    const excluded = count('已排除')
    const failed = count('收录异常')
    const unknown = values.length - indexed - unseen - excluded - failed

    return (
      '<tr><th scope="row">' +
      escape(key) +
      '</th>' +
      [values.length, indexed, unseen, excluded, failed, unknown]
        .map((n, i) => '<td data-label="' + headers[i] + '">' + n + '</td>')
        .join('') +
      '</tr>'
    )
  })

  return table(['栏目', ...headers], rows)
}
