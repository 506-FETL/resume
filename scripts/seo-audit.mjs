import { readFile } from 'node:fs/promises'
import { JSDOM } from 'jsdom'
import { featured } from '../src/guides/featured.ts'
import { tools } from '../src/guides/navigation.ts'
import { noindex, site, verification } from './seo-config.mjs'
import { discoveryIssues, mapDifference } from './search-monitor/discovery.ts'

function locations(xml) {
  const document = new JSDOM(xml, { contentType: 'application/xml' }).window
    .document

  return [...document.querySelectorAll('urlset > url > loc')].map(
    (node) => node.textContent,
  )
}

export async function publicUrls() {
  // 按待验收版本取公开清单，避免线上漏发页面时只检查剩余的条目。
  const expected = locations(await readFile('dist/sitemap.xml', 'utf8'))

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

  async function request(path, status, contentType) {
    const response = await fetch(new URL(path, origin), {
      redirect: 'manual',
      signal: AbortSignal.timeout(12000),
    })

    check(
      response.status === status,
      path,
      'HTTP ' + response.status + '，预期 ' + status,
    )

    if (contentType)
      check(
        response.headers.get('content-type')?.includes(contentType),
        path,
        '响应类型应包含 ' + contentType,
      )

    return response
  }

  async function inspect() {
    const robots = await (
      await request('/robots.txt', 200, 'text/plain')
    ).text()

    check(
      robots.includes('Sitemap: ' + site.href + 'sitemap.xml'),
      '/robots.txt',
      '缺少正确的地图地址',
    )

    check(
      !/^Disallow:\s*\/\s*$/im.test(robots),
      '/robots.txt',
      '发现全站禁止抓取规则',
    )

    const sitemap = await request('/sitemap.xml', 200)

    if (!sitemap.headers.get('content-type')?.includes('xml')) {
      if (sitemap.headers.get('content-type')?.includes('html'))
        issues.push(
          '/sitemap.xml 返回 HTML，请先检查正式站是否已发布构建地图及静态路由。',
        )
      else issues.push('/sitemap.xml 响应类型不是 XML')

      await sitemap.body?.cancel()
    } else {
      const xml = await sitemap.text()
      const urls = locations(xml)

      const map = new JSDOM(xml, { contentType: 'application/xml' }).window
        .document

      for (const item of featured) {
        const entry = [...map.querySelectorAll('url')].find(
          (node) =>
            node.querySelector('loc')?.textContent ===
            new URL(item.path, site).href,
        )

        check(
          entry?.getElementsByTagNameNS(
            'http://www.google.com/schemas/sitemap-image/1.1',
            'loc',
          )[0]?.textContent === new URL(item.image + '.webp', site).href,
          item.path,
          '图片地图不匹配',
        )
      }

      const difference = mapDifference(expected, urls)

      sitemapMatches = sitemap.status === 200 && !difference

      if (difference) issues.push('/sitemap.xml · ' + difference)
    }

    const titles = new Set()
    const fallback = []
    let homepage
    const toolScripts = new Set()
    const links = new Map()
    const paths = new Set(expected.map((url) => new URL(url).pathname))

    for (const url of expected) {
      const { pathname } = new URL(url)
      const response = await request(pathname, 200, 'text/html')
      const html = await response.text()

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
              'meta[name="robots"],meta[name="googlebot"]',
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

          const script = await request(src, 200, 'javascript')

          await script.body?.cancel()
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
            const response = await request(
              image + suffix + '.webp',
              200,
              'image/webp',
            )

            await response.body?.cancel()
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
      const doc = new JSDOM(await response.text()).window.document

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
