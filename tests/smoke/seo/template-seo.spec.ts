import { expect, test } from '@playwright/test'
import { featured } from '../../../src/guides/catalog/featured'

test.use({ javaScriptEnabled: false })

for (const width of [360, 1440]) {
  test('模板详情、示例图片和选用入口 ' + width, async ({ page, request }) => {
    await page.setViewportSize({ width, height: 850 })
    await page.goto('/resume-templates')

    const hrefs = await page
      .locator('.papers a')
      .evaluateAll((links) => links.map((a) => a.getAttribute('href')))

    expect(hrefs).toEqual(featured.map((item) => item.path))
    expect(hrefs).toHaveLength(10)

    const origin = new URL(
      (await page.locator('link[rel=canonical]').getAttribute('href'))!,
    ).origin

    const map = await (await request.get('/sitemap.xml')).text()

    for (const item of featured) {
      const response = await page.goto(item.path)

      expect(response?.status()).toBe(200)
      await expect(page.locator('h1')).toContainText(item.label)

      await expect(page.locator('.trail a').last()).toHaveAttribute(
        'href',
        '/resume-templates',
      )

      await expect(page.locator('link[rel=canonical]')).toHaveAttribute(
        'href',
        origin + item.path,
      )

      await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
        'content',
        origin + item.image + '-share.webp',
      )

      await expect(page.locator('.choose')).toHaveAttribute(
        'href',
        '/template?preview=' + item.id,
      )

      await expect(page.locator('.papers a')).toHaveCount(2)

      const img = page.locator('figure img')

      await expect(page.locator('figcaption')).toHaveText('查看大图')

      await expect(
        page.locator('.pairings a').filter({ hasText: '简历范例' }),
      ).toHaveCount(0)

      await expect(img).toHaveAttribute('alt', new RegExp(item.label))
      await expect(img).toHaveJSProperty('naturalWidth', 794)
      await expect(img).toHaveJSProperty('naturalHeight', 1123)

      expect(map).toContain(
        '<loc>' +
          origin +
          item.path +
          '</loc><image:image><image:loc>' +
          origin +
          item.image +
          '.webp</image:loc>',
      )

      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width)
    }

    expect((await request.get('/resume-templates/missing')).status()).toBe(404)
  })
}

test('移动端预览图片加载前后保留相同尺寸', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })

  let resume!: () => void

  const ready = new Promise<void>((resolve) => {
    resume = resolve
  })

  await page.route('**/navy-sidebar-resume.webp', async (route) => {
    await ready
    await route.continue()
  })

  await page.goto('/resume-templates/navy-sidebar', {
    waitUntil: 'domcontentloaded',
  })

  const image = page.locator('figure img')
  const before = await image.boundingBox()

  resume()
  await expect(image).toHaveJSProperty('naturalWidth', 794)
  expect(before?.width).toBeGreaterThan(340)
  expect(await image.boundingBox()).toEqual(before)
})
