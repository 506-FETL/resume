import { expect, test } from 'vitest'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  readGoogle,
  propertyFor,
  pacificDate,
} from '../../../scripts/search-monitor/google'
import { readCsv, parseTable } from '../../../scripts/search-monitor/csv'
import { renderReport } from '../../../scripts/search-monitor/report'
import {
  shift,
  rate,
  inspectLabel,
} from '../../../scripts/search-monitor/model'

const site = new URL('https://www.example.com/')
const urls = [site.href, site.href + 'jd-match']
const now = new Date('2026-03-03T03:00:00Z')
const meta = { site: site.href, created: now.toISOString(), urls }

test('资源名称与太平洋时区日期跨月、跨年及闰日', () => {
  expect(propertyFor(site)).toBe(site.href)

  expect(propertyFor(site, 'sc-domain:example.com')).toBe(
    'sc-domain:example.com',
  )

  expect(() => propertyFor(site, 'sc-domain:ample.com')).toThrow()
  expect(pacificDate(now)).toBe('2026-03-02')
  expect(shift('2024-03-01', -1)).toBe('2024-02-29')
  expect(shift('2026-01-01', -1)).toBe('2025-12-31')
})

test('Google 只读采集区分收录状态和曝光，汇总独立获取，排除未结算日期', async () => {
  const calls: string[] = []

  const request: typeof fetch = async (input, options) => {
    const url = String(input)

    calls.push(url)

    expect(new Headers(options?.headers).get('authorization')).toBe(
      'Bearer secret',
    )

    expect(options?.redirect).toBe('error')

    if (url.includes('sitemaps/')) {
      expect(options?.method).toBe('GET')

      expect(decodeURIComponent(url)).toContain(
        'sc-domain:example.com/sitemaps/' + site.href + 'sitemap.xml',
      )

      return Response.json({
        lastDownloaded: '2026-02-01T02:00:00Z',
        errors: '0',
        warnings: '1',
      })
    }

    const body = JSON.parse(String(options?.body))

    if (url.endsWith('index:inspect')) {
      expect(urls).toContain(body.inspectionUrl)

      const indexStatusResult =
        body.inspectionUrl === site.href
          ? { verdict: 'PASS', lastCrawlTime: '2026-02-11T00:00:00Z' }
          : { verdict: 'NEUTRAL', googleCanonical: site.href }

      return Response.json({ inspectionResult: { indexStatusResult } })
    }

    expect(url).toMatch(/searchAnalytics\/query$/)

    const filter = new RegExp(
      body.dimensionFilterGroups[0].filters[0].expression,
    )

    expect(urls.every((link) => filter.test(link))).toBe(true)
    expect(filter.test(site.href + 'workspace')).toBe(false)
    expect(filter.test(site.href + '?q=test')).toBe(false)

    if (body.dataState === 'all')
      return Response.json({
        metadata: { first_incomplete_date: '2026-03-01' },
      })

    expect(body.dataState).toBe('final')
    expect(body.aggregationType).toBe('byPage')

    const keys = body.dimensions.map((dimension: string) =>
      dimension === 'page' ? site.href : '<script>query</script>',
    )

    return Response.json({
      rows: [
        {
          keys: keys.length ? keys : undefined,
          clicks: keys.length ? 3 : 8,
          impressions: 100,
          position: 5,
        },
      ],
    })
  }

  const data = await readGoogle(
    site,
    urls,
    'secret',
    'sc-domain:example.com',
    request,
    now,
  )

  expect(calls).toHaveLength(16)
  expect(data.errors).toEqual([])
  expect(data.sitemap).toContain('警告 1')
  expect(data.inspections.map(inspectLabel)).toEqual(['已收录', '已排除'])

  expect(data.current).toMatchObject({
    startDate: '2026-02-01',
    endDate: '2026-02-28',
    total: { clicks: 8 },
  })

  expect(data.previous).toMatchObject({
    startDate: '2026-01-04',
    endDate: '2026-01-31',
  })

  expect(data.current?.pages.get(site.href)?.clicks).toBe(3)

  const html = renderReport({ ...meta, mode: 'api', ...data })

  expect(html).toContain('规范网址差异')
  expect(html).toContain('&lt;script&gt;query')
  expect(html).not.toContain('<script>')
  expect(html).not.toContain('secret')
})

test.each([401, 403, 429])(
  '权限或配额失败 %s 不暴露响应，不继续请求',
  async (status) => {
    let count = 0

    const data = await readGoogle(site, urls, 'secret', site.href, async () => {
      count++

      return new Response('sensitive', { status })
    })

    expect(count).toBe(1)
    expect(data.errors).toHaveLength(1)
    expect(data.errors[0]).toContain(String(status))
    expect(data.errors[0]).not.toContain('sensitive')
    expect(data.inspections).toEqual([])
    expect(data.current?.total).toBeUndefined()
  },
)

test('缺少地图、无流量或单页请求失败时保留其他页面的有效结果', async () => {
  const data = await readGoogle(
    site,
    urls,
    'secret',
    site.href,
    async (input, options) => {
      if (String(input).includes('/sitemaps/'))
        return new Response(null, { status: 404 })
      if (String(input).endsWith('index:inspect')) {
        if (JSON.parse(String(options?.body)).inspectionUrl === site.href)
          throw Error('private')

        return Response.json({
          inspectionResult: { indexStatusResult: { verdict: 'FAIL' } },
        })
      }

      return Response.json({})
    },
    now,
  )

  expect(data.sitemap).toContain('未找到')
  expect(data.current?.endDate).toBe('2026-02-27')
  expect(data.errors).toHaveLength(2)
  expect(data.errors.join()).toContain('站点地图 · HTTP 404')
  expect(data.errors.join()).not.toContain('private')
  expect(data.inspections.map(inspectLabel)).toEqual(['检查失败', '收录异常'])

  expect(renderReport({ ...meta, mode: 'api', ...data })).toContain(
    '未返回数据',
  )
})

async function csv(start: string, days = 28) {
  const folder = await mkdtemp(join(tmpdir(), 'gresume-test-'))

  const rows = Array.from(
    { length: days },
    (_, i) => shift(start, i) + (i === 0 ? ',1,5,20%,10' : ',0,1,0%,2'),
  )

  await Promise.all([
    writeFile(
      join(folder, 'Chart.csv'),
      '\uFEFFDate,Clicks,Impressions,CTR,Position\r\n' + rows.join('\r\n'),
    ),
    writeFile(
      join(folder, '网页.csv'),
      '热门网页,点击次数,展示次数,点击率,平均排名\n' +
        site.href +
        ',1,4,25%,1\n' +
        site.href +
        'workspace,1,3,33%,3',
    ),
    writeFile(
      join(folder, 'Queries.csv'),
      'Top queries,Clicks,Impressions,CTR,Position\n"简历, ""示例""",1,5,20%,3',
    ),
  ])

  return folder
}

test('解压目录按日期汇总，按曝光加权，处理双语列、BOM、引号并过滤工作台', async () => {
  const folder = await csv('2026-02-01')
  const prior = await csv('2026-01-04')
  const { current, previous } = await readCsv(folder, urls, prior)

  expect(current?.total).toEqual({
    clicks: 1,
    impressions: 32,
    position: 104 / 32,
  })

  expect(rate(current!.total!)).toBe(1 / 32)
  expect(rate({ impressions: 0, clicks: 0, position: null })).toBeNull()
  expect(current?.queries.has('简历, "示例"')).toBe(true)
  expect(current?.pages.size).toBe(1)
  expect(previous?.endDate).toBe('2026-01-31')
  await expect(readCsv(folder, urls, folder)).rejects.toThrow('相邻')

  await expect(readCsv(await csv('2026-02-01', 27), urls)).rejects.toThrow(
    '连续',
  )

  expect(() =>
    parseTable('日期,点击量,曝光次数,排名\n2026-02-10,x,12,1'),
  ).toThrow()
})
