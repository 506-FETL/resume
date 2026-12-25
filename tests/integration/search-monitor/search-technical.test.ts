import { createRequire } from 'node:module'
import { afterEach, expect, test, vi } from 'vitest'
import { readGoogle } from '../../../scripts/search-monitor/google'

const require = createRequire(import.meta.url)
const { auditSite } = require('../../../scripts/seo/seo-audit.mjs')
const { site } = require('../../../scripts/seo/seo-config.mjs')
const map = 'http://www.sitemaps.org/schemas/sitemap/0.9'
const home = site.href

afterEach(() => vi.unstubAllGlobals())

async function audit({
  extra = '',
  xml = `<urlset xmlns="${map}"><url><loc>${home}</loc></url></urlset>`,
  fail = '',
  disconnect = '',
  meta = '',
} = {}) {
  const seen: string[] = []

  vi.stubGlobal('fetch', async (url: URL) => {
    const path = url.pathname

    seen.push(path)

    if (
      path === disconnect &&
      seen.filter((value) => value === path).length === 1
    )
      throw new TypeError('fetch failed')

    if (path === fail) throw new Error('private')
    if (path === '/robots.txt')
      return new Response(
        'User-agent: *\nAllow: /\nSitemap: ' + home + 'sitemap.xml\n' + extra,
      )
    if (path === '/sitemap.xml')
      return new Response(xml, {
        headers: { 'Content-Type': 'application/xml' },
      })

    return new Response(
      path === '/'
        ? `<title>首页</title><link rel="canonical" href="${home}"><meta name="description" content="简介">${meta}<main><h1>首页</h1></main>`
        : '<meta name="robots" content="noindex">',
      {
        status: path === '/seo-probe-not-found' ? 404 : 200,
        headers: { 'Content-Type': 'text/html' },
      },
    )
  })

  const { issues, sitemapMatches } = await auditSite([home])

  return { seen, sitemapMatches, text: issues.join('\n') }
}

test('地图与抓取规则分别检查，保留注释和空的禁止规则', async () => {
  const normal = await audit({ extra: '# Disallow: /\nDisallow:   # 空规则' })

  expect(normal.text).not.toMatch(/robots\.txt/)
  expect(normal.sitemapMatches).toBe(true)

  const blocked = await audit({
    extra: 'User-agent: Googlebot\nDisallow: /sitemap.xml',
  })

  expect(blocked.text).toContain('/robots.txt')
})

test('识别单独针对 Bing 的禁索引指令', async () => {
  const result = await audit({
    meta: '<meta name="Bingbot" content="noindex">',
  })

  expect(result.text).toContain('索引指令')
})

test.each([
  '<urlset xmlns="urn:bad"><url><loc>' + home + '</loc></url></urlset>',
  `<urlset xmlns="${map}"><url><loc xmlns="">${home}</loc></url></urlset>`,
  '<urlset>',
])('无效地图不算清单匹配，继续核对正文和应用入口 %s', async (xml) => {
  const result = await audit({ xml })

  expect(result.sitemapMatches).toBe(false)
  expect(result.text).toContain('/sitemap.xml')
  expect(result.seen).toContain('/workspace')
})

test('单个请求失败时保留所查路径，继续检查其他页面且不输出错误原文', async () => {
  const result = await audit({ fail: '/sitemap.xml' })

  expect(result.text).toContain('/sitemap.xml')
  expect(result.text).not.toContain('private')
  expect(result.seen).toContain('/seo-probe-not-found')
})

test('公开页请求断开只重试一次，返回有效响应后仍检查正文', async () => {
  const result = await audit({
    disconnect: '/',
    meta: '<meta name="robots" content="noindex">',
  })

  expect(result.seen.filter((path) => path === '/')).toHaveLength(2)
  expect(result.text).toContain('索引指令')
  expect(result.text).not.toContain('请求失败')
})

test('地图重提后保留时间和未知状态，未报告的错误数不显示为零', async () => {
  const data = await readGoogle(site, null, 'test', home, async () =>
    Response.json({
      type: 'unknown',
      lastSubmitted: '2026-12-17T04:00:00Z',
      lastDownloaded: '2026-12-17T02:10:00Z',
    }),
  )

  expect(data.sitemap).toContain('04:00:00')
  expect(data.sitemap).toContain('02:10:00')
  expect(data.sitemap).not.toContain('错误 0')
  expect(data.sitemap).toContain('类型未知')
  expect(data.errors.join()).toContain('早于')
})

test('Google 明确判定文件并非地图时，保留诊断并提示核对响应', async () => {
  const data = await readGoogle(site, null, 'test', home, async () =>
    Response.json({
      type: 'notSitemap',
      lastDownloaded: '2026-12-17T04:10:00Z',
      errors: '0',
    }),
  )

  expect(data.sitemap).toContain('未识别为站点地图')
  expect(data.errors.join()).toContain('XML')
})
