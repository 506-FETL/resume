import { expect, test } from '@playwright/test'
import { articles } from '../../src/guides/articles'
import { samples } from '../../src/guides/samples'
import { featured } from '../../src/guides/featured'

const guides = [
  '/resume-templates',
  '/resume-examples',
  '/ai-resume-optimization',
  ...samples.map((item) => item.path),
  '/resume-writing',
  ...articles.map((item) => item.path),
]

test.describe('公开首页的原始 HTML', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } })

  test('不依赖脚本即可阅读正文，规范网址、分享和站点地图一致', async ({
    page,
    request,
  }) => {
    await page.goto('/?utm_source=smoke')
    await expect(page.locator('main h1')).toHaveText('在线简历制作平台')
    await expect(page.locator('main a[href="/workspace"]')).toBeVisible()
    await expect(page.locator('#guide > ol li')).toHaveCount(8)

    const last = page.locator('#guide > ol li').last()

    await last.scrollIntoViewIfNeeded()
    await expect(last).toBeInViewport()
    await expect(page.locator('.story-frame')).toBeHidden()

    if (
      process.env.VERCEL_ENV !== 'preview' &&
      process.env.SEO_NOINDEX !== 'true'
    ) {
      await expect(
        page.locator('meta[name="robots"][content*="noindex"]'),
      ).toHaveCount(0)
    }

    await expect(page).toHaveTitle(/在线简历平台.*GResume/)

    const canonical = await page
      .locator('link[rel="canonical"]')
      .getAttribute('href')

    const site = new URL(canonical!)

    const data = JSON.parse(
      await page.locator('script[type="application/ld+json"]').innerText(),
    )

    expect(site.href).toBe(site.origin + '/')

    expect(data).toMatchObject({
      '@type': 'WebSite',
      name: 'GResume',
      url: site.href,
    })

    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
      'content',
      site.href,
    )

    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      'content',
      site.href + 'gresume.jpg',
    )

    expect(
      (await request.get('/gresume.jpg')).headers()['content-type'],
    ).toContain('image/jpeg')

    const robots = await request.get('/robots.txt')
    const sitemap = await request.get('/sitemap.xml')

    expect(await robots.text()).toContain(
      'Sitemap: ' + site.href + 'sitemap.xml',
    )

    expect(sitemap.headers()['content-type']).toContain('xml')

    const urls = (await sitemap.text()).match(/<loc>.*?<\/loc>/g)

    expect(urls).toHaveLength(50)

    expect(urls).toEqual([
      '<loc>' + site.href + '</loc>',
      ...[
        ...guides,
        ...featured.map((item) => item.path),
        '/resume-checker',
        '/jd-match',
      ].map((path) => '<loc>' + site.origin + path + '</loc>'),
    ])
  })
})

test('工作台与分享页不参与收录，未知地址不回退首页', async ({ request }) => {
  for (const path of [
    '/workspace',
    '/resume',
    '/resume/editor?jobId=test',
    '/template',
    '/login',
    '/reset-password',
    '/share/view/test-token',
    '/tracker',
    '/assistant',
    '/experience',
    '/history',
    '/profile',
    '/optimize',
    '/settings',
    '/sign-up',
    '/forgot-password',
    '/share',
    '/changelog',
  ]) {
    const response = await request.get(path)
    const html = await response.text()

    expect(response.status(), path).toBe(200)
    expect(html, path).toContain('<meta name="robots" content="noindex"')
    expect(html, path).not.toMatch(/canonical|home-title|og:title|test-token/)
  }

  for (const path of [
    '/not-a-page',
    '/resume-examples/missing-job',
    '/resume-writing/missing-article',
    '/share/view/test/extra',
    '/api/missing',
    '/assets/missing.js',
  ]) {
    expect((await request.get(path)).status(), path).toBe(404)
  }

  const redirect = await request.get('/index.html?from=smoke', {
    maxRedirects: 0,
  })

  expect(redirect.status()).toBe(308)
  expect(redirect.headers().location).toBe('/?from=smoke')
})

for (const width of [390, 1440]) {
  test('首页接管和岗位恢复 ' + width, async ({ page }) => {
    const errors: string[] = []
    const resources: string[] = []

    page.on('pageerror', (error) => errors.push(error.message))

    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })

    page.on('request', (request) => resources.push(request.url()))
    await page.setViewportSize({ width, height: 850 })

    await page.emulateMedia({
      reducedMotion: width === 390 ? 'reduce' : 'no-preference',
    })

    await page.goto('/', { waitUntil: 'networkidle' })

    const tab = page.getByRole('tab', { name: '前端开发' })

    await tab.click()
    await expect(tab).toHaveAttribute('aria-selected', 'true')
    await page.reload({ waitUntil: 'networkidle' })
    await expect(tab).toHaveAttribute('aria-selected', 'true')

    await expect(page.locator('.version-desk')).toHaveAttribute(
      'data-reduced-motion',
      String(width === 390),
    )

    expect(
      await page.evaluate(() => document.body.scrollWidth),
    ).toBeLessThanOrEqual(width)

    expect(
      resources.filter((url) => /workspace-app|resume-editor|\.wasm/.test(url)),
    ).toEqual([])

    expect(errors).toEqual([])
    await page.route('https://**', (route) => route.abort())
    await page.locator('header a[href="/workspace"]').click()
    await expect(page).toHaveURL(/\/workspace$/)

    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      'content',
      'noindex',
    )
  })
}

test('根路径认证回调进入工作台并清除首页标记', async ({ page, baseURL }) => {
  await page.route('**/*', (route) =>
    new URL(route.request().url()).origin === baseURL
      ? route.continue()
      : route.abort(),
  )

  await page.goto('/?error=access_denied#test')
  await expect(page).toHaveURL(/\/workspace/)

  await expect(
    page.locator(
      'link[rel="canonical"], .public-home, meta[property="og:title"]',
    ),
  ).toHaveCount(0)

  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    'content',
    'noindex',
  )
})

test('无效深链接仍能从 404 返回工作台', async ({ page }) => {
  await page.route('https://**', (route) => route.abort())

  const response = await page.goto('/missing-page')

  expect(response?.status()).toBe(404)

  await expect(
    page.getByRole('heading', { name: '找不到这个页面' }),
  ).toBeVisible()

  await expect(page.locator('main a[href="/workspace"]').last()).toBeVisible()
})

test.describe('公开内容页', () => {
  test.use({
    javaScriptEnabled: false,
    contextOptions: { reducedMotion: 'reduce' },
  })

  test('从首页能读到每份范例，网址与面包屑一致', async ({ page, request }) => {
    const titles = new Set<string>()
    const descriptions = new Set<string>()
    const targets = new Set<string>()
    const scripts: string[] = []

    await page.goto('/')

    const origin = new URL(
      (await page.locator('link[rel="canonical"]').getAttribute('href'))!,
    ).origin

    const entry = await page
      .locator('footer nav[aria-label="简历指南"] a')
      .evaluateAll((links) => links.map((a) => a.getAttribute('href')))

    expect(entry).toEqual(guides.slice(0, 3))

    // 首页会预加载交互脚本，指南独立返回静态正文。
    page.on('request', (req) => {
      if (req.resourceType() === 'script') scripts.push(req.url())
    })

    for (const path of guides) {
      const response = await page.goto(path + '?utm_source=check')

      expect(response?.status(), path).toBe(200)
      await expect(page.locator('main h1')).toHaveCount(1)

      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        'href',
        origin + path,
      )

      await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
        'content',
        origin + path,
      )

      const client = page.locator('script[src]')

      if (path === '/resume-examples') {
        await expect(client).toHaveCount(1)

        await expect(client).toHaveAttribute(
          'src',
          /^\/assets\/sample-search-[\w-]+\.js$/,
        )
      } else await expect(client).toHaveCount(0)

      if (
        process.env.VERCEL_ENV !== 'preview' &&
        process.env.SEO_NOINDEX !== 'true'
      ) {
        await expect(
          page.locator('meta[name="robots"][content*="noindex"]'),
        ).toHaveCount(0)
      }

      const trail = JSON.parse(
        await page.locator('script[type="application/ld+json"]').innerText(),
      )

      const expected = path.startsWith('/resume-examples/')
        ? ['/', '/resume-examples', path]
        : path.startsWith('/resume-writing/')
          ? ['/', '/resume-writing', path]
          : ['/', path]

      expect(trail['@type']).toBe('BreadcrumbList')

      expect(
        trail.itemListElement.map((item: { item: string }) => item.item),
      ).toEqual(expected.map((item) => origin + item))

      expect(await page.locator('.trail > *').allTextContents()).toEqual(
        trail.itemListElement.map((item: { name: string }) => item.name),
      )

      titles.add(await page.title())

      descriptions.add(
        (await page
          .locator('meta[name="description"]')
          .getAttribute('content'))!,
      )

      const links = await page
        .locator('main a')
        .evaluateAll((items) => items.map((a) => a.getAttribute('href')!))

      if (path === '/resume-examples')
        expect(links).toEqual(
          expect.arrayContaining(samples.map((item) => item.path)),
        )
      if (path.startsWith('/resume-examples/'))
        expect(links).toContain('/resume')
      if (path === '/ai-resume-optimization')
        expect(links).toContain('/optimize')
      if (path === '/resume-templates') expect(links).toContain('/template')

      links
        .filter((link) => !link.startsWith('#'))
        .forEach((link) => targets.add(link))

      const redirect = await request.get(path + '.html?from=test', {
        maxRedirects: 0,
      })

      expect(redirect.status()).toBe(308)
      expect(redirect.headers().location).toBe(path + '?from=test')
    }

    expect(titles.size).toBe(guides.length)
    expect(descriptions.size).toBe(guides.length)
    expect(scripts).toEqual([])

    for (const path of targets)
      expect((await request.get(path)).status(), path).toBe(200)
  })

  test('窄屏版式完整，键盘能从目录进入范例', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 720 })

    for (const path of guides) {
      await page.goto(path)

      expect(
        await page.evaluate(() => document.body.scrollWidth),
        path,
      ).toBeLessThanOrEqual(320)

      if (path === '/resume-templates') {
        await expect(page.locator('.sheet')).toHaveCount(3)

        expect(
          await page
            .locator('.sheet')
            .evaluateAll((sheets) =>
              sheets.every((el) => el.scrollHeight <= el.clientHeight + 1),
            ),
        ).toBe(true)
      }
    }

    await page.goto('/resume-examples')

    const first = page.getByRole('link', { name: '前端开发工程师简历范例' })

    await first.focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/resume-examples\/frontend-developer$/)
    await page.reload()
    await expect(page.locator('main h1')).toHaveText('前端开发工程师简历范例')
  })
})
