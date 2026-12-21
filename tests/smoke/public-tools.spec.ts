import { expect, test } from '@playwright/test'

const checker = '/resume-checker'
const match = '/jd-match'
const guide = '/ai-resume-optimization'

test.describe('无脚本正文', () => {
  test.use({ javaScriptEnabled: false })

  test('优化指南链接到两页工具，示例与面包屑可以直接阅读', async ({ page }) => {
    await page.goto(guide)

    const origin = new URL(
      (await page.locator('link[rel=canonical]').getAttribute('href'))!,
    ).origin

    for (const path of [checker, match]) {
      await page.locator('main a[href="' + path + '"]').click()

      await expect(page.locator('link[rel=canonical]')).toHaveAttribute(
        'href',
        origin + path,
      )

      await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
        'content',
        origin + path,
      )

      await expect(page.locator('#walkthrough')).toContainText(
        path === match ? '自动化测试' : '实习证明',
      )

      await expect(page.locator('.next')).toContainText(
        path === match ? '同义表达' : '阅读顺序',
      )

      await expect(page.locator('.next a').first()).toHaveAttribute(
        'href',
        path === match ? checker : match,
      )

      const data = JSON.parse(
        await page.locator('script[type="application/ld+json"]').innerText(),
      )

      expect(
        data.itemListElement.map((item: { item: string }) => item.item),
      ).toEqual([origin + '/', origin + guide, origin + path])

      await page.locator('.trail a').last().click()
      await expect(page).toHaveURL(new RegExp(guide + '$'))
    }
  })
})

for (const path of [checker, match]) {
  test(
    path + ' 只加载一个工具脚本，断网也能检查和清空',
    async ({ page, context }) => {
      const requests: string[] = []
      const scripts: string[] = []

      page.on('request', (r) => {
        requests.push(r.url())

        if (r.resourceType() === 'script') scripts.push(r.url())
      })

      await page.goto(path)

      const resume = page.getByLabel('简历正文')
      const run = page.locator('#run')
      const report = page.locator('#report')

      await expect(run).toBeEnabled()
      expect(scripts).toHaveLength(1)
      expect(scripts[0]).toContain('/assets/public-tools-')

      const url = page.url()

      requests.length = 0
      await context.setOffline(true)
      await run.press('Enter')
      await expect(resume).toBeFocused()
      await expect(page.getByRole('alert')).toContainText('请先粘贴')
      await page.getByRole('button', { name: '填入示例' }).click()
      await expect(page.locator('#sample')).toBeDisabled()

      const sampleLines = await page
        .locator('#walkthrough blockquote')
        .allInnerTexts()

      const inputs = await page.getByRole('textbox').all()

      const filled = (
        await Promise.all(inputs.map((field) => field.inputValue()))
      ).join('\n')

      for (const line of sampleLines.join('\n').split('\n')) {
        expect(filled).toContain(line)
      }

      await run.press('Enter')
      await expect(report).toBeFocused()

      await expect(report).toContainText(
        path === match ? '3 个关键词中找到 2 个' : '有 2 项需要核对',
      )

      await expect(report).toContainText(
        path === match ? '自动化测试' : '某某公司',
      )

      await page.getByRole('button', { name: '返回修改' }).click()
      await expect(resume).toBeFocused()
      await resume.fill('React 组件库\n离线检查标记')
      await expect(report).toBeHidden()
      await run.click()
      await expect(report).toBeVisible()
      expect(page.url()).toBe(url)

      expect(
        await page.evaluate(async () => [
          localStorage.length,
          sessionStorage.length,
          (await indexedDB.databases()).length,
          document.cookie,
        ]),
      ).toEqual([0, 0, 0, ''])

      await page.getByRole('button', { name: '清空' }).click()
      await expect(resume).toBeFocused()
      await expect(report).toBeHidden()
      await expect(report.locator('h2,dl')).toHaveText(['', ''])

      for (const field of await page.getByRole('textbox').all())
        await expect(field).toHaveValue('')
      expect(requests).toEqual([])
    },
  )
}

test('窄屏 JD 允许指定词，原文作为纯文字显示，离开返回后清空', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 760 })
  await page.goto(match)

  const resume = page.getByLabel('简历正文')
  const run = page.locator('#run')
  const job = page.locator('#job-text')
  const terms = page.locator('#terms')

  await resume.fill('JavaScript <img src=x> C++ ' + '样'.repeat(2000))
  await run.click()
  await expect(job).toBeFocused()
  await job.fill('！！！')
  await run.click()
  await expect(terms).toBeFocused()
  await terms.fill('Java,JavaScript, C++,c++')
  await run.click()
  await expect(page.locator('#report')).toContainText('3 个关键词中找到 2 个')
  await expect(page.locator('#report-title')).toBeInViewport()
  await expect(page.locator('#report dd').first()).toHaveText('Java')
  await expect(page.locator('#report dd').last()).toContainText('<img src=x>')
  await expect(page.locator('#report img')).toHaveCount(0)

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  )

  await page.locator('.next a').first().click()
  await expect(page).toHaveURL(/resume-checker$/)
  await page.goBack()
  await expect(run).toBeEnabled()

  for (const field of [resume, job, terms]) await expect(field).toHaveValue('')
  await expect(page.locator('#report')).toBeHidden()
})

test('脚本失败时保留示例和重试入口，避免用户输入后丢失', async ({ page }) => {
  const toolScript = /\/assets\/public-tools-[^/]+\.js$/

  await page.route(toolScript, (route) => route.abort(), { times: 1 })

  // 静态表单本来就禁用。先确认脚本已失败，再检查重试入口。
  await Promise.all([
    page.waitForEvent('requestfailed', (req) => toolScript.test(req.url())),
    page.goto(checker, { waitUntil: 'commit' }),
  ])

  await expect(page.getByLabel('简历正文')).toBeDisabled()
  await expect(page.locator('#walkthrough')).toBeVisible()
  await page.getByRole('link', { name: '重新加载工具' }).click()
  await expect(page.getByLabel('简历正文')).toBeEnabled()
  await page.getByLabel('简历正文').fill('文'.repeat(30001))
  await page.locator('#run').click()
  await expect(page.getByRole('alert')).toContainText('请分段检查')
})
