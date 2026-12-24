import { createRequire } from 'node:module'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  discoveryIssues,
  mapDifference,
} from '../../../scripts/search-monitor/discovery'
import { recordCrawls } from '../../../scripts/search-monitor/crawls'
import { expect, test } from 'vitest'
import { readGoogle } from '../../../scripts/search-monitor/google'
import { readCsv } from '../../../scripts/search-monitor/csv'
import { renderReport } from '../../../scripts/search-monitor/report'
import { shift, inspectLabel } from '../../../scripts/search-monitor/model'

const site = new URL('https://www.example.org/')
const home = site.href
const jd = home + 'jd-match'
const check = home + 'resume-checker'
const urls = [home, jd, check]
const meta = { site: home, created: '2026-12-16T12:00:00Z', urls }

test('地图差异仅披露已知的缺失路径，首页直达工具并在两步内覆盖其他页面', () => {
  const detail = home + 'resume-examples/new-graduate'
  const map = mapDifference(urls, [home, jd, home + 'share/private'])

  expect(map).toContain('缺少 1')
  expect(map).toContain('/resume-checker')
  expect(map).not.toContain('private')
  expect(mapDifference(urls, [check, jd, home])).toBe('')
  expect(mapDifference(urls, [...urls, home])).toContain('重复')

  const links = new Map([
    ['/', new Set(['/jd-match'])],
    ['/jd-match', new Set(['/resume-checker'])],
    ['/resume-checker', new Set(['/resume-examples/new-graduate'])],
  ])

  const issues = () =>
    discoveryIssues([...urls, detail], links, ['/jd-match', '/resume-checker'])

  expect(issues().join()).toContain('首页缺少直达链接 /resume-checker')
  expect(issues().join()).toContain('/resume-examples/new-graduate')
  links.get('/')!.add('/resume-checker')
  expect(issues()).toEqual([])
})

const queries = [
  'GResume 模板',
  '506Resume.cc',
  '项目经历 <img>',
  'debugresume',
]

function googleRequest(fail = false): typeof fetch {
  return async (input, options) => {
    const url = String(input)

    if (url.includes('sitemaps/'))
      return Response.json({
        lastDownloaded: '2026-12-01T05:10:00Z',
        errors: '1',
        contents: [
          { type: 'web', submitted: '0', indexed: 56 },
          { type: 'image', submitted: 9 },
        ],
      })

    const body = JSON.parse(String(options?.body))

    if (url.endsWith('index:inspect')) {
      const item =
        body.inspectionUrl === home
          ? { verdict: 'PASS', lastCrawlTime: '2026-12-01T06:00:00Z' }
          : { verdict: 'NEUTRAL', coverageState: 'Google 无法识别此网址' }

      return Response.json({ inspectionResult: { indexStatusResult: item } })
    }
    if (body.dataState === 'all') return Response.json({})

    const dimension = body.dimensions.join()

    if (fail && dimension === 'page,query')
      return new Response('private', { status: 500 })

    const current = body.endDate === '2026-12-13'

    const keys: Record<string, string[][]> = {
      'page,query': [
        [jd, queries[2]],
        [check, queries[2]],
        [home, queries[0]],
        [home + 'share/private', 'private'],
      ],
      device: [['MOBILE']],
      country: [['chn']],
      query: queries.map((q) => [q]),
      page: [[home]],
      '': [[]],
    }

    return Response.json({
      rows: keys[dimension].map((key, i) => ({
        keys: key,
        impressions: 100 + i,
        position: i === 0 ? 4 : 20,
        clicks: (current ? 4 : 2) + i,
      })),
    })
  }
}

test('分开呈现地图异常、未知网址和收录，真实联合维度按同词同页对比，隔离非公开地址', async () => {
  const data = await readGoogle(
    site,
    urls,
    'secret',
    site.href,
    googleRequest(),
    new Date(meta.created),
  )

  expect(data.sitemap).toContain('网页 0')
  expect(data.errors.join()).toContain('站点地图')

  expect(data.inspections.map(inspectLabel)).toEqual([
    '已收录',
    '尚未识别',
    '尚未识别',
  ])

  expect(data.current?.pairs?.get(jd)?.get(queries[2])?.clicks).toBe(4)
  expect(data.current?.pairs?.get(check)?.get(queries[2])?.clicks).toBe(5)
  expect(data.current?.pairs?.size).toBe(3)

  const html = renderReport({ ...meta, ...data, mode: 'api', technical: [] })
  const { JSDOM } = createRequire(import.meta.url)('jsdom')
  const doc: Document = new JSDOM(html).window.document

  expect(doc.querySelector('#opportunities')?.textContent).toContain(
    '/jd-match',
  )

  expect(doc.querySelector('#opportunities')?.textContent).not.toContain(
    'GResume',
  )

  expect(doc.querySelector('#opportunities')?.textContent).toContain('+2')
  expect(doc.querySelector('#brand')?.textContent).toContain('品牌词')
  expect(doc.querySelector('#brand')?.textContent).toContain('非品牌词')
  expect(html).toContain('移动设备')
  expect(html).toContain('中国')
  expect(html).toContain('简历工具')
  expect(html).not.toContain('private')
  expect(doc.querySelector('img,script')).toBeNull()
  expect(doc.querySelector('#indexing')?.textContent).not.toContain('已排除')
})

test('联合查询失败保留总数和独立表，不从单维结果拼接网址', async () => {
  const data = await readGoogle(
    site,
    urls,
    'secret',
    site.href,
    googleRequest(true),
    new Date(meta.created),
  )

  expect(data.current?.total?.clicks).toBe(4)
  expect(data.errors.join()).toContain('网页与搜索词')
  expect(data.current?.pairs).toBeUndefined()

  expect(renderReport({ ...meta, ...data, mode: 'api' })).toContain(
    '未取得网页与搜索词的联合数据',
  )
})

test('线上清单未核对通过时只读取地图，保留待处理状态，不推算提交数', async () => {
  const calls: string[] = []

  const data = await readGoogle(
    site,
    null,
    'secret',
    site.href,
    async (input) => {
      calls.push(String(input))

      return Response.json({
        isPending: true,
        contents: [{ type: 'image', submitted: 3 }],
      })
    },
  )

  expect(calls).toHaveLength(1)
  expect(calls[0]).toContain('/sitemaps/')
  expect(data.current).toBeUndefined()
  expect(data.inspections).toEqual([])
  expect(data.sitemap).toContain('等待处理')
  expect(data.sitemap).toContain('未返回网页数')
  expect(data.errors.join()).toContain('已跳过')
})

test('同一词改换落地页时不比较前后排名，品牌分组只合计返回的词', async () => {
  const data = await readGoogle(
    site,
    urls,
    'secret',
    site.href,
    googleRequest(),
    new Date(meta.created),
  )

  data.previous?.pairs?.delete(jd)

  const { JSDOM } = createRequire(import.meta.url)('jsdom')

  const doc: Document = new JSDOM(
    renderReport({ ...meta, ...data, mode: 'api' }),
  ).window.document

  const rows = doc.querySelectorAll('#opportunities tbody tr')

  expect(rows[0].textContent).toContain('/resume-checker')
  expect(rows[0].querySelector('td small')?.textContent).toBe('+2')
  expect(rows[1].textContent).toContain('/jd-match')
  expect(rows[1].querySelector('td small')).toBeNull()

  const groups = doc.querySelectorAll<HTMLTableRowElement>('#brand tbody tr')

  expect(groups[0].cells[1].firstChild?.textContent).toBe('13')
  expect(groups[1].cells[1].firstChild?.textContent).toBe('9')
  expect(groups[1].cells[3].firstChild?.textContent).toBe('4.48%')
})

test('离线 CSV 用真实联合表、设备表和地区表，独立导出不推断对应关系', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'search-csv-'))

  const save = (file: string, text: string) =>
    writeFile(join(folder, file + '.csv'), text)

  const days = Array.from(
    { length: 28 },
    (_, i) => shift('2026-10-01', i) + ',1,3,4',
  )

  await save('days', 'Date,Clicks,Impressions,Position\n' + days.join('\n'))
  await save('pages', 'Page,Clicks,Impressions,Position\n' + jd + ',1,3,4')
  await save('query', '查询,点击量,展示次数,平均排名\n项目,1,3,4')
  expect((await readCsv(folder, urls)).current?.pairs).toBeUndefined()
  await save('devices', '设备,点击量,展示次数,平均排名\n手机,1,3,4')
  await save('country', 'Country,Clicks,Impressions,Position\nChina,1,3,4')

  await save(
    'both',
    'Query,Page,Clicks,Impressions,Position\n项目,' +
      jd +
      ',1,3,4\n项目,' +
      home +
      'workspace,2,5,6',
  )

  const data = await readCsv(folder, urls)

  expect(data.current?.pairs?.get(jd)?.get('项目')?.clicks).toBe(1)
  expect(data.current?.pairs?.size).toBe(1)
  expect(data.current?.devices.get('手机')?.impressions).toBe(3)
  expect(data.current?.countries.get('China')?.position).toBe(4)
})

test('仅保留本机见过的最早抓取时间，不把首次运行时间当抓取日期', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'search-history-'))
  const old = '2026-12-01T15:30:00Z'
  const latest = '2026-12-10T00:00:00Z'

  await recordCrawls(folder, [{ url: jd, verdict: 'PASS', lastCrawlTime: old }])

  const result = await recordCrawls(folder, [
    { url: jd, verdict: 'PASS', lastCrawlTime: latest },
    { url: home, verdict: 'ERROR' },
  ])

  expect(result[0].firstSeenCrawl).toBe(old)
  expect(result[0].lastCrawlTime).toBe(latest)
  expect(result[1].firstSeenCrawl).toBeUndefined()
})
