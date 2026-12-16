import { expect, test } from '@playwright/test'

test.use({ javaScriptEnabled: false })

test('首页无需脚本就能找到两个公开工具和按岗位整理的指南', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveTitle(/在线简历平台/)
  await expect(page.locator('h1')).toHaveText('在线简历制作平台')

  for (const path of [
    '/jd-match',
    '/resume-checker',
    '/resume-writing',
    '/resume-examples/new-graduate',
  ]) {
    await expect(page.locator('a[href="' + path + '"]').first()).toBeVisible()
  }
})

test('目录按领域定位岗位，范例能选用推荐模板并回到对应指南', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await page.goto('/resume-examples')

  const jobs = page.locator('main a[href^="/resume-examples/"]')

  await expect(jobs).toHaveCount(23)

  const job = page.getByRole('link', { name: /Java 后端工程师简历范例/ })

  await job.focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/resume-examples\/java-developer$/)
  await expect(page.locator('.paper')).toContainText('项目经历')
  await expect(page.locator('.revision p')).toContainText('同一笔付款')

  await expect(
    page.locator('main a[href^="/template?preview="]'),
  ).toHaveAttribute('href', '/template?preview=classic-ribbon')

  await page
    .locator('main a[href="/resume-writing/project-experience"]')
    .click()

  await expect(page.locator('main h1')).toContainText('项目经历')

  await expect(
    page.locator('main a[href="/resume-examples/java-developer"]'),
  ).toBeVisible()

  await page.locator('.trail a').last().click()
  await expect(page).toHaveURL(/\/resume-writing$/)
  await expect(page.locator('main a[href^="/resume-writing/"]')).toHaveCount(10)
})

test('每份简历都能打开配套指南、详情与正确的模板预览', async ({ page }) => {
  await page.goto('/resume-examples')

  const paths = await page
    .locator('.jobs a')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href')!))

  const backlinks = new Map<string, string[]>()

  for (const path of paths) {
    await page.goto(path)

    await expect(page.locator('.trail [aria-current]')).not.toContainText(
      '简历范例',
    )

    await expect(page.locator('.case-tabs')).toHaveText('简历全文简历点评')

    const highlights = await page.locator('.project mark').allTextContents()

    const annotations = await page
      .locator('.notes .extract mark')
      .allTextContents()

    expect(highlights, path).toHaveLength(2)
    expect(annotations, path).toEqual(highlights)
    await expect(page.locator('.revision h2')).toHaveText('这份简历好在哪里？')

    const article = await page
      .locator('aside a[href^="/resume-writing/"]')
      .getAttribute('href')

    const template = await page
      .locator('aside a[href^="/resume-templates/"]')
      .getAttribute('href')

    const previews = page.locator('main a[href^="/template?preview="]')

    await expect(previews).toHaveCount(
      path === '/resume-examples/new-graduate' ? 2 : 1,
    )

    for (const link of await previews.all()) {
      await expect(link).toHaveAttribute(
        'href',
        '/template?preview=' + template!.split('/').pop(),
      )
    }

    await expect(page.locator('aside img')).toHaveAttribute(
      'src',
      template!.replace('/resume-templates/', '/guides/previews/') +
        '-resume-small.webp',
    )

    backlinks.set(article!, [...(backlinks.get(article!) ?? []), path])
  }

  expect(backlinks.size).toBe(10)

  for (const [path, expected] of backlinks) {
    await page.goto(path)

    const headings = await page
      .locator('.lesson article section > h2')
      .allTextContents()

    await expect(page.locator('.contents details a')).toHaveText(headings)
    await expect(page.locator('#case')).toHaveCount(1)

    const links = await page
      .locator('.related .jobs a')
      .evaluateAll((items) => items.map((item) => item.getAttribute('href')!))

    expect(links.sort(), path).toEqual(expected.sort())
  }
})
