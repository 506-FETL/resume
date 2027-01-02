import { expect, test } from '@playwright/test'

test('简历检查演示按实习证明更正两处，手填内容不能被示例覆盖', async ({
  page,
  context,
}) => {
  await page.goto('/resume-checker')
  await context.setOffline(true)

  const resume = page.locator('#resume-text')
  const report = page.locator('#report')
  const revise = page.getByRole('button', { name: '用更正示例复查' })

  await expect(page.locator('#walkthrough .rewrite')).toContainText('2025.03', {
    timeout: 1500,
  })

  await page.locator('#sample').click()
  await page.locator('#run').press('Enter')
  await expect(report).toContainText('有 2 项需要核对')
  await revise.press('Enter')
  await expect(report).toContainText('这 5 项暂未发现问题')
  await expect(resume).toHaveValue(/2025.03 — 2025.07/)
  await expect(revise).toBeHidden()
  await page.locator('#clear').click()
  await page.locator('#sample').click()
  await resume.fill('2025.07 — 2025.03  留下我的文字')
  await page.locator('#run').click()
  await expect(revise).toBeHidden()
  await expect(resume).toHaveValue(/留下我的文字/)
})

test('关闭脚本仍能对照原句、改写和判断依据，继续读项目经历指南', async ({
  browser,
  baseURL,
}) => {
  const page = await browser.newPage({
    baseURL,
    javaScriptEnabled: false,
    viewport: { width: 320, height: 740 },
  })

  await page.goto('/jd-match')

  const example = page.locator('#walkthrough')

  await expect(example).toContainText('手工测试')
  await expect(example.getByRole('heading', { name: '改写后' })).toBeVisible()
  await expect(example.locator('mark')).toHaveText('自动化测试')

  await expect(page.locator('.next')).toContainText('不会 Java', {
    useInnerText: true,
  })

  await page
    .locator('.next a[href="/resume-writing/project-experience"]')
    .click()

  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    '项目经历',
  )

  await page.locator('article a[href="/jd-match"]').click()
  await expect(page).toHaveURL(/\/jd-match$/)
  await page.close()
})

for (const width of [375, 1366]) {
  test(
    '试用改写只改示例，重新核对沿用原岗位，清空移除对比 · ' + width,
    async ({ page, context }) => {
      await page.setViewportSize({ width, height: 816 })

      await page.emulateMedia({
        reducedMotion: width === 375 ? 'reduce' : 'no-preference',
      })

      await page.goto('/jd-match')

      const requests: string[] = []

      page.on('request', (r) => requests.push(r.url()))
      await context.setOffline(true)

      const text = page.getByLabel('简历正文')
      const job = page.locator('#job-text')
      const report = page.locator('#report')
      const run = page.locator('#run')
      const apply = page.getByRole('button', { name: '用改写示例复查' })

      await page.getByRole('button', { name: '填入示例' }).click()

      const original = await text.inputValue()
      const description = await job.inputValue()
      const rewrite = await page.locator('#walkthrough .rewrite').innerText()

      await run.press('Enter')
      await expect(report).toContainText('3 个关键词中找到 2 个')
      await expect(report).toContainText(rewrite)
      await expect(text).toHaveValue(original)
      await expect(report.locator('mark')).toHaveText(['React', '组件库'])
      await apply.press('Enter')
      await expect(job).toHaveValue(description)
      await expect(text).toHaveValue('项目经历\n' + rewrite)
      await expect(report).toBeFocused()
      await expect(report).toContainText('3 个关键词中找到 3 个')
      await expect(report).toContainText('新增：自动化测试')
      await expect(apply).toBeHidden()

      await page.getByRole('button', { name: '返回修改' }).click()
      await text.fill('维护 React 组件库，手工测试提交按钮。')
      await expect(report).toBeHidden()
      await page.getByRole('button', { name: '重新核对' }).click()
      await expect(report).toContainText('不再出现：自动化测试')
      await expect(apply).toBeHidden()

      await page.locator('#clear').click()
      await expect(text).toHaveValue('')
      await expect(job).toHaveValue('')
      await expect(report).toBeHidden()
      await page.locator('#sample').click()
      await run.click()
      await expect(report).not.toContainText('新增')
      await expect(report).not.toContainText('不再出现')
      expect(requests).toEqual([])
    },
  )
}

test('定位首次命中的原句，修改后复查，换岗位或手动词后重置对比', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await page.goto('/jd-match')

  const text = page.locator('#resume-text')
  const report = page.locator('#report')
  const run = page.locator('#run')
  const job = page.locator('#job-text')
  const terms = page.locator('#terms')
  const sentence = '还不会 Java'

  const body =
    '  JavaScript 和 JavaScript。\n' +
    '整理表单记录。\n'.repeat(50) +
    '  ' +
    sentence +
    '。\n' +
    '其他经历。\n'.repeat(50)

  await text.fill(body)
  await job.fill('Java, React')
  await run.click()
  await expect(report).toContainText('否定')

  await expect(page.locator('.next')).not.toContainText('不会 Java', {
    useInnerText: true,
  })

  await expect(report.locator('mark')).toHaveText('Java')

  const locate = report.getByRole('button', { name: /定位原句.*Java/ })

  await locate.press('Enter')
  await expect(text).toBeFocused()
  await expect(text).toBeInViewport()

  const selection = await text.evaluate((e: HTMLTextAreaElement) => [
    e.selectionStart,
    e.selectionEnd,
    e.scrollTop,
  ])

  expect(selection.slice(0, 2)).toEqual([
    body.indexOf(sentence),
    body.indexOf(sentence) + sentence.length,
  ])

  expect(selection[2]).toBeGreaterThan(0)
  await page.keyboard.insertText('维护 React 组件库')
  await expect(report).toBeHidden()
  await run.click()
  await expect(report).toContainText('新增：React')
  await expect(report).toContainText('不再出现：Java')
  await job.fill('React, JavaScript')
  await run.click()
  await expect(report).not.toContainText('新增')
  await terms.fill('Java,React,React,C++')
  await run.click()
  await expect(report).not.toContainText('不再出现')
  await expect(report).toContainText('3 个关键词中找到 1 个')

  await expect(
    page.getByRole('button', { name: '用改写示例复查' }),
  ).toBeHidden()

  await expect(page.locator('body')).not.toContainText('录用概率')

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  )
})
