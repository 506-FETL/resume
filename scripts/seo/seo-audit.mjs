import { readFile } from 'node:fs/promises'
import { JSDOM } from 'jsdom'
import { featured } from '../../src/guides/catalog/featured.ts'
import { tools } from '../../src/guides/navigation.ts'
import { noindex, site, verification } from './seo-config.mjs'
import { discoveryIssues, mapDifference } from '../search-monitor/discovery.ts'

function parseMap(xml) {
  const document = new JSDOM(xml, { contentType: 'application/xml' }).window
    .document

  const namespace = 'http://www.sitemaps.org/schemas/sitemap/0.9'
  const root = document.documentElement

  if (root.namespaceURI !== namespace || root.localName !== 'urlset')
    throw Error('站点地图根节点或命名空间不正确')

  const entries = [...root.children]

  const urls = entries.map((entry) => {
    const locations = [...entry.children].filter(
      (node) => node.localName === 'loc' && node.namespaceURI === namespace,
    )

    if (
      entry.namespaceURI !== namespace ||
      entry.localName !== 'url' ||
      locations.length !== 1 ||
      !locations[0].textContent.trim()
    )
      throw Error('站点地图每项应包含一个网页网址')

    return locations[0].textContent.trim()
  })

  return { urls, entries }
}

export async function publicUrls({ fromSource = false } = {}) {
  // 按待验收版本取公开清单，避免线上漏发页面时只检查剩余的条目。
  let expected

  if (fromSource) {
    const { sourcePublicUrls } = await import('../public-pages/render.mjs')

    expected = await sourcePublicUrls(site)
  } else {
    expected = parseMap(await readFile('dist/sitemap.xml', 'utf8')).urls
  }

  if (
    !expected.includes(site.href) ||
    new Set(expected).size !== expected.length ||
    expected.some((value) => {
      const url = new URL(value)

      return (
        url.origin !== site.origin ||
        url.search ||
        url.hash ||
        url.username ||
        url.password
      )
    })
  )
    throw new Error('构建域名与 SEO_SITE_URL 不一致，请重新构建')

  return expected
}

export async function auditSite(expected, origin = site.href, local = false) {
  const issues = []
  let sitemapMatches = false

  function check(ok, path, message) {
    if (!ok) issues.push((path === '/' ? '首页' : path) + ' · ' + message)
  }

  async function request(path, status, contentType, retry = true) {
    let received = false

    try {
      const response = await fetch(new URL(path, origin), {
        redirect: 'manual',
        signal: AbortSignal.timeout(12000),
      })

      received = true

      const mime = response.headers.get('content-type')?.toLowerCase() ?? ''

      check(
        response.status === status,
        path,
        'HTTP ' + response.status + '，预期 ' + status,
      )

      if (contentType && !mime.includes(contentType)) {
        const message =
          contentType === 'xml' && mime.includes('html')
            ? '返回 HTML，请检查构建地图及静态路由'
            : '响应类型应包含 ' + contentType

        check(false, path, message)
      }

      if (
        response.status !== status ||
        !contentType ||
        !mime.includes(contentType) ||
        contentType === 'javascript' ||
        contentType === 'image/webp'
      ) {
        await response.body?.cancel()

        return
      }

      return { headers: response.headers, text: await response.text() }
    } catch (error) {
      // 仅在只读巡检尚未收到 HTTP 响应时重试一次，保留真实的状态码和正文错误。
      if (
        !received &&
        retry &&
        ['TimeoutError', 'TypeError'].includes(error.name)
      )
        return request(path, status, contentType, false)

      check(
        false,
        path,
        error.name === 'TimeoutError'
          ? '请求超时'
          : '请求失败，请检查网络或响应中断',
      )
    }
  }

  async function inspectMap() {
    const sitemap = await request('/sitemap.xml', 200, 'xml')

    if (!sitemap) return

    let map

    try {
      map = parseMap(sitemap.text)
    } catch {
      issues.push('/sitemap.xml · XML 格式、命名空间或网址节点不正确')

      return
    }

    const difference = mapDifference(expected, map.urls)

    sitemapMatches = !difference

    if (difference) issues.push('/sitemap.xml · ' + difference)

    for (const item of featured) {
      const entry = map.entries[map.urls.indexOf(new URL(item.path, site).href)]

      check(
        entry?.getElementsByTagNameNS(
          'http://www.google.com/schemas/sitemap-image/1.1',
          'loc',
        )[0]?.textContent === new URL(item.image + '.webp', site).href,
        item.path,
        '图片地图不匹配',
      )
    }
  }

  async function inspect() {
    const robots = await request('/robots.txt', 200, 'text/plain')

    if (robots) {
      const rules = robots.text
        .replace(/#.*$/gm, '')
        .split(/\r?\n/)
        .map((line) => line.trim())

      check(
        rules.includes('Sitemap: ' + site.href + 'sitemap.xml'),
        '/robots.txt',
        '缺少正确的地图地址',
      )

      // 本站发布的规则允许全部路径。只报告与该约定的偏差，不推断具体爬虫的优先级。
      check(
        !rules.some((line) => /^disallow\s*:\s*\S/i.test(line)),
        '/robots.txt',
        '出现额外的禁止抓取规则，请核对适用爬虫与路径',
      )
    }

    await inspectMap()

    const titles = new Set()
    const fallback = []
    let homepage
    const toolScripts = new Set()
    const links = new Map()
    const paths = new Set(expected.map((url) => new URL(url).pathname))

    for (const url of expected) {
      const { pathname } = new URL(url)
      const response = await request(pathname, 200, 'text/html')

      if (!response) continue

      const html = response.text

      if (pathname === '/') homepage = html
      else if (homepage && homepage === html) {
        fallback.push(pathname)
        continue
      }

      const doc = new JSDOM(html).window.document

      links.set(
        pathname,
        new Set(
          [...doc.querySelectorAll('a[href]')]
            .map((anchor) => anchor.getAttribute('href'))
            .filter((path) => paths.has(path)),
        ),
      )

      const blocked = /\bnoindex\b|\bnone\b/i.test(
        [
          response.headers.get('x-robots-tag'),
          ...[
            ...doc.querySelectorAll(
              'meta[name="robots" i],meta[name="googlebot" i],meta[name="bingbot" i]',
            ),
          ].map((tag) => tag.content),
        ].join(' '),
      )

      check(blocked === (local && noindex), pathname, '索引指令与目标环境不符')

      check(
        doc.querySelectorAll('main h1').length === 1,
        pathname,
        '缺少唯一的正文主标题',
      )

      check(doc.title && !titles.has(doc.title), pathname, '标题缺失或重复')
      titles.add(doc.title)

      check(
        doc.querySelector('link[rel="canonical"]')?.href === url,
        pathname,
        '规范网址不匹配',
      )

      check(
        doc.querySelector('meta[name="description"]')?.content?.trim(),
        pathname,
        '缺少摘要',
      )

      if (tools.some((tool) => tool.path === pathname)) {
        const src = doc
          .querySelector('script[type="module"][src]')
          ?.getAttribute('src')

        check(
          doc.querySelector('#walkthrough blockquote') &&
            doc.querySelector('#run'),
          pathname,
          '缺少工具示例或检查按钮',
        )

        if (!src || !/^\/assets\/public-tools-[\w-]+\.js$/.test(src)) {
          check(false, pathname, '工具脚本缺失或路径异常')
        } else if (!toolScripts.has(src)) {
          toolScripts.add(src)

          await request(src, 200, 'javascript')
        }
      }

      const template = featured.find((item) => item.path === pathname)

      if (template) {
        const image = template.image

        check(
          doc.querySelector('main figure img')?.getAttribute('src') ===
            image + '.webp',
          pathname,
          '模板预览不匹配',
        )

        check(
          doc.querySelector('meta[property="og:image"]')?.content ===
            new URL(image + '-share.webp', site).href,
          pathname,
          '模板分享图不匹配',
        )

        await Promise.all(
          ['', '-small', '-share'].map(async (suffix) => {
            await request(image + suffix + '.webp', 200, 'image/webp')
          }),
        )
      }
      if (pathname === '/') {
        for (const { name, value } of verification) {
          check(
            doc.querySelector(`meta[name="${name}"]`)?.content === value,
            pathname,
            '验证标签不匹配 ' + name,
          )
        }
      }
    }

    if (links.size === expected.length)
      issues.push(
        ...discoveryIssues(
          expected,
          links,
          tools.map((tool) => tool.path),
        ),
      )

    if (fallback.length)
      issues.push(
        fallback.length +
          ' 个公开页面返回了与首页相同的 HTML。请核对静态页面和路由，例如 ' +
          fallback.slice(0, 3).join('、') +
          '。',
      )

    for (const path of ['/workspace', '/share/view/seo-check']) {
      const response = await request(path, 200, 'text/html')

      if (!response) continue

      const doc = new JSDOM(response.text).window.document

      check(
        doc.querySelector('meta[name="robots"][content*="noindex"]') &&
          !doc.querySelector('link[rel="canonical"]'),
        path,
        '应用入口缺少 noindex 或包含公开页规范链接',
      )
    }

    await request('/seo-probe-not-found', 404)
  }

  try {
    await inspect()
  } catch (error) {
    issues.push(error.message)
  }

  return { issues, sitemapMatches }
}
