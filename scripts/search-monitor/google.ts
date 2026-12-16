import { z } from 'zod'
import escapeRegExp from 'lodash/escapeRegExp.js'
import { shift, period, type SearchData } from './model.ts'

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
  .default(0)

const sitemap = z.object({
  lastDownloaded: z.iso.datetime({ offset: true }).optional(),
  isPending: z.boolean().optional(),
  warnings: count,
  errors: count,
})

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
  urls: string[],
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
        if (response.status === 404 && label === '站点地图') {
          data.sitemap = '平台未找到该地图，请核对资源与提交记录'

          return
        }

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
    data.sitemap = [
      map.isPending
        ? '等待处理'
        : '错误 ' + map.errors + ' 项，警告 ' + map.warnings + ' 项',
      map.lastDownloaded
        ? '上次下载 ' + map.lastDownloaded.slice(0, 10)
        : '暂无下载时间',
    ].join(' · ')
  }

  if (blocked) return data

  const filters = [
    {
      filters: [
        {
          dimension: 'page',
          operator: 'includingRegex',
          expression: '^(' + urls.map(escapeRegExp).join('|') + ')$',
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

  async function performance(endDate: string) {
    const result = period(endDate)

    for (const dimension of ['total', 'page', 'query']) {
      const response = await read(
        endDate +
          ' ' +
          { total: '汇总', page: '网页', query: '搜索词' }[dimension],
        endpoint,
        analytics,
        {
          startDate: result.startDate,
          endDate,
          dimensions: dimension === 'total' ? [] : [dimension],
          type: 'web',
          dataState: 'final',
          aggregationType: 'byPage',
          dimensionFilterGroups: filters,
          rowLimit: dimension === 'query' ? 1000 : Math.max(1, urls.length),
        },
      )

      if (!response) continue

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
        if (dimension === 'page') {
          if (urls.includes(key)) result.pages.set(key, metric)
        } else result.queries.set(key, metric)
      }
    }

    return result
  }

  data.current = await performance(end)
  data.previous = await performance(shift(end, -28))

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
