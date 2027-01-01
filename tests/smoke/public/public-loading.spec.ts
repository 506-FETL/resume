import { expect, test } from '@playwright/test'

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test('从范例到模板入口的跨页导航 · ' + reducedMotion, async ({ page }) => {
    const errors: string[] = []

    page.on('pageerror', (error) => errors.push(error.message))
    await page.emulateMedia({ reducedMotion })

    await page.route('https://api.github.com/repos/506-fetl/resume', (route) =>
      route.fulfill({ json: null }),
    )

    await page.route('**/official_resume_template_catalog?*', (route) =>
      route.fulfill({ json: [] }),
    )

    await page.route('**/rpc/official_resume_template_facets*', (route) =>
      route.fulfill({ json: { styles: [], layouts: [] } }),
    )

    await page.route('**/official_template_card_summaries?*', (route) =>
      route.fulfill({ json: [] }),
    )

    await page.goto('/resume-examples/customer-success')
    await page.getByRole('link', { name: '使用模板', exact: true }).click()

    await expect(
      page.getByText('这套模板已下架或不存在，请选择其他模板。'),
    ).toBeVisible()

    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      'content',
      'noindex',
    )

    expect(errors).toEqual([])
  })
}

test('首页从 HTML 发现两份手写字体，应用入口不预取', async ({
  page,
  request,
}) => {
  const fonts: string[] = []
  const styles: string[] = []

  page.on('request', (r) => {
    if (r.resourceType() === 'stylesheet') styles.push(r.url())
    if (r.resourceType() === 'font' && r.url().includes('sketch-'))
      fonts.push(r.url())
  })

  const preload = 'link[rel="preload"][as="font"][crossorigin]'
  const source = await (await request.get('/')).text()

  expect(
    source.match(/<link[^>]*rel="preload"[^>]*as="font"[^>]*>/g),
  ).toHaveLength(2)

  await page.goto('/')
  await page.evaluate(() => document.fonts.ready)

  const hrefs = await page
    .locator(preload)
    .evaluateAll((items) => items.map((item) => (item as HTMLLinkElement).href))

  expect(styles).toEqual([])
  expect(fonts.sort()).toEqual(hrefs.sort())
  expect(new Set(fonts).size).toBe(2)

  expect(await (await request.get('/workspace')).text()).not.toMatch(
    /sketch-.*\.woff2/,
  )
})

test('范例、指南、工具与模板详情无需等待外部样式', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route('**/*.css', (route) => route.abort())

  for (const path of [
    '/resume-templates/default',
    '/resume-examples/new-graduate',
    '/resume-writing/no-internship',
    '/jd-match',
  ]) {
    await page.goto(path)
    await expect(page.locator('main h1')).toBeVisible()
    await expect(page.locator('link[rel="stylesheet"]')).toHaveCount(0)
    await expect(page.locator('body')).toHaveCSS('margin', '0px')
  }
})

test('目录仅首张纸样优先，详情页的相关推荐保持懒加载', async ({ page }) => {
  await page.goto('/resume-templates')

  const paper = page.locator('.papers img')

  await expect(paper.first()).toHaveAttribute('fetchpriority', 'high')

  await expect(page.locator('.papers img[fetchpriority="high"]')).toHaveCount(1)

  await expect(paper.last()).toHaveAttribute('loading', 'lazy')

  await page.goto('/resume-templates/default')

  await expect(page.locator('figure img')).toHaveAttribute(
    'fetchpriority',
    'high',
  )

  await expect(page.locator('.papers img[fetchpriority="high"]')).toHaveCount(0)
  await expect(page.locator('.papers img[loading="lazy"]')).toHaveCount(2)
})
