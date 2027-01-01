import { z } from 'zod'
import escapeRegExp from 'es-toolkit/compat/escapeRegExp'
import { shift, period, addPair, type SearchData } from './model.ts'

const row = z.object({
  keys: z.array(z.string()).optional(),
  clicks: z.number().nonnegative(),
  impressions: z.number().nonnegative(),
  position: z.number().nonnegative().optional(),
})

const analytics = z.object({ rows: z.array(row).default([]) })

const probe = z.object({
  metadata: z
    .object({
      first_incomplete_date: z.iso.date().optional(),
      firstIncompleteDate: z.iso.date().optional(),
    })
    .optional(),
})

const inspection = z.object({
  inspectionResult: z.object({
    indexStatusResult: z.object({
      verdict: z.string(),
      coverageState: z.string().optional(),
      lastCrawlTime: z.iso.datetime({ offset: true }).optional(),
      googleCanonical: z.string().optional(),
      userCanonical: z.string().optional(),
    }),
  }),
})

const count = z
  .union([z.number().int().nonnegative(), z.string().regex(/^\d+$/)])
  .transform(Number)

const sitemap = z.object({
  type: z.string().optional(),
  lastSubmitted: z.iso.datetime({ offset: true }).optional(),
  lastDownloaded: z.iso.datetime({ offset: true }).optional(),
  isPending: z.boolean().optional(),
  warnings: count.optional(),
  errors: count.optional(),
  contents: z
    .array(z.object({ type: z.string(), submitted: count.optional() }))
    .optional(),
})

const dimensions = [
  ['total', '汇总', []],
  ['pages', '网页', ['page']],
  ['queries', '搜索词', ['query']],
  ['pairs', '网页与搜索词', ['page', 'query']],
  ['devices', '设备', ['device']],
  ['countries', '国家或地区', ['country']],
] as const

export function propertyFor(site: URL, value = site.href) {
  if (value === site.href) return value
  if (value.startsWith('sc-domain:')) {
    const domain = value.slice(10)

    if (domain === site.hostname || site.hostname.endsWith('.' + domain))
      return value
  }

  throw Error('GSC_PROPERTY 与公开站点不匹配')
}

export function pacificDate(now: Date) {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Los_Angeles',
  }).format(now)
}

const failures: Record<number, string> = {
  401: '令牌无效或已过期',
  403: '请检查只读权限、站点授权和 API 是否已启用',
  404: '资源不存在',
  429: '请求达到限额，稍后重试',
}

export async function readGoogle(
  site: URL,
  urls: string[] | null,
  token: string,
  property = site.href,
  request = fetch,
  now = new Date(),
): Promise<SearchData> {
  const data: SearchData = { inspections: [], errors: [] }
  const siteUrl = propertyFor(site, property)

  const base =
    'https://www.googleapis.com/webmasters/v3/sites/' +
    encodeURIComponent(siteUrl)

  let blocked = false

  async function read<T>(
    label: string,
    url: string,
    schema: z.ZodType<T>,
    body?: object,
  ) {
    if (blocked) return

    try {
      const response = await request(url, {
        method: body ? 'POST' : 'GET',
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json',
        },
        body: body ? JSON.stringify(body) : undefined,
        redirect: 'error',
        signal: AbortSignal.timeout(12000),
      })

      if (!response.ok) {
        if ([401, 403, 429].includes(response.status)) blocked = true
        if (response.status === 404 && label === '站点地图')
          data.sitemap = '平台未找到该地图，请核对资源与提交记录'

        data.errors.push(
          label +
            ' · HTTP ' +
            response.status +
            ' ' +
            (failures[response.status] ?? '请求失败'),
        )

        return
      }

      const result = schema.safeParse(await response.json())

      if (result.success) return result.data

      data.errors.push(label + ' · 返回数据格式异常')
    } catch {
      data.errors.push(label + ' · 请求失败或响应无效')
    }
  }

  const map = await read(
    '站点地图',
    base + '/sitemaps/' + encodeURIComponent(new URL('sitemap.xml', site).href),
    sitemap,
  )

  if (map) {
    const submitted = map.contents?.find(
      (entry) => entry.type === 'web',
    )?.submitted

    const earlier =
      map.lastSubmitted &&
      map.lastDownloaded &&
      Date.parse(map.lastDownloaded) < Date.parse(map.lastSubmitted)

    let type = '类型未知'

    if (map.type === 'notSitemap') {
      type = '未识别为站点地图'
      data.errors.push('Google 未将该文件识别为站点地图，请核对 XML 响应。')
    } else if (map.type && map.type !== 'unknown') type = '类型 ' + map.type

    data.sitemap = [
      map.isPending ? '等待处理' : '',
      type,
      map.lastSubmitted ? '上次提交 ' + map.lastSubmitted : '暂无提交时间',
      map.lastDownloaded ? '上次下载 ' + map.lastDownloaded : '暂无下载时间',
      map.errors === undefined ? '未返回错误数' : '错误 ' + map.errors + ' 项',
      map.warnings === undefined
        ? '未返回警告数'
        : '警告 ' + map.warnings + ' 项',
      submitted === undefined
        ? '未返回网页数'
        : '提交网页 ' + submitted + ' 个',
    ]
      .filter(Boolean)
      .join(' · ')

    if (earlier) data.errors.push('地图下载早于最近提交，请等待新的下载记录。')
    if (map.errors)
      data.errors.push(
        'Google 站点地图有错误，请查看平台详情，并用实际网址测试确认当前能否下载。',
      )
    else if (!map.isPending && !map.lastDownloaded)
      data.errors.push('Google 未提供地图下载记录，请核对平台的抓取状态。')
    else if (
      urls &&
      !map.isPending &&
      !earlier &&
      submitted !== undefined &&
      submitted !== urls.length
    )
      data.errors.push(
        'Google 站点地图网页数与本地清单不同，请核对发布版本和上次下载日期。',
      )
  }

  if (!urls) {
    data.errors.push(
      '正式站地图与本地构建清单未核对通过，已跳过逐页收录和效果查询。请核对部署版本与地图响应。',
    )

    return data
  }

  if (blocked) return data

  const filters = [
    {
      filters: [
        {
          dimension: 'page',
          operator: 'includingRegex',
          expression:
            '^' +
            escapeRegExp(site.origin) +
            '(' +
            urls.map((url) => escapeRegExp(new URL(url).pathname)).join('|') +
            ')$',
        },
      ],
    },
  ]

  const endpoint = base + '/searchAnalytics/query'
  const today = pacificDate(now)

  const recent = await read('可用日期', endpoint, probe, {
    startDate: shift(today, -10),
    endDate: today,
    type: 'web',
    dimensions: ['date'],
    dimensionFilterGroups: filters,
    aggregationType: 'byPage',
    dataState: 'all',
  })

  if (blocked) return data

  const cutoff =
    recent?.metadata?.first_incomplete_date ??
    recent?.metadata?.firstIncompleteDate

  const end = cutoff && cutoff <= today ? shift(cutoff, -1) : shift(today, -3)

  async function performance(endDate: string, urls: string[]) {
    const result = period(endDate)

    for (const [dimension, label, keys] of dimensions) {
      const response = await read(endDate + ' ' + label, endpoint, analytics, {
        startDate: result.startDate,
        endDate,
        dimensions: keys,
        type: 'web',
        dataState: 'final',
        aggregationType: 'byPage',
        dimensionFilterGroups: filters,
        rowLimit:
          dimension === 'total'
            ? 1
            : dimension === 'pages'
              ? urls.length
              : 1000,
      })

      if (!response) continue

      if (
        response.rows.some(
          (item) =>
            keys.length &&
            (item.keys?.length !== keys.length ||
              item.keys.some((key) => !key.trim())),
        )
      ) {
        data.errors.push(endDate + ' ' + label + ' · 返回维度不完整')
        continue
      }

      if (dimension === 'pairs') result.pairs = new Map()

      for (const item of response.rows) {
        const metric = {
          clicks: item.clicks,
          impressions: item.impressions,
          position: item.impressions ? (item.position ?? null) : null,
        }

        if (dimension === 'total') {
          result.total = metric
          continue
        }

        const key = item.keys?.[0]

        if (!key) continue
        if (dimension === 'pairs') {
          if (urls.includes(key))
            addPair(result.pairs!, key, item.keys![1], metric)
        } else if (dimension === 'pages') {
          if (urls.includes(key)) result.pages.set(key, metric)
        } else result[dimension].set(key, metric)
      }
    }

    return result
  }

  data.current = await performance(end, urls)
  data.previous = await performance(shift(end, -28), urls)

  for (const url of urls) {
    if (blocked) break

    const details = await read(
      new URL(url).pathname,
      'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect',
      inspection,
      { siteUrl, inspectionUrl: url, languageCode: 'zh-CN' },
    )

    data.inspections.push({
      url,
      ...(details?.inspectionResult.indexStatusResult ?? { verdict: 'ERROR' }),
    })
  }

  return data
}
