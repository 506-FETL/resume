import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { decode } from './cloud'
import { openAssistant, signIn } from './page'
import { openTools } from './optimize-fixture'

test('本地核对、AI 比对与换工具后保留输入，纯文本可查找并完整下载', async ({
  page,
  baseURL,
}) => {
  const state = await openTools(page, baseURL)
  let ai = 0
  let payload = ''

  await page.route('https://p0.invalid/functions/v1/llm-proxy', (route) => {
    ai++
    payload = route.request().postData() ?? ''

    const result = {
      summary: '可补充组件的复用范围。',
      extractedKeywords: ['React', 'Vue'],
      matchedKeywords: ['React'],
      recommendations: ['写明使用组件的业务。'],
    }

    const chunk = {
      choices: [
        { delta: { content: JSON.stringify(result) }, finish_reason: 'stop' },
      ],
    }

    return route.fulfill({
      contentType: 'text/event-stream',
      body: 'data: ' + JSON.stringify(chunk) + '\n\ndata: [DONE]\n\n',
    })
  })

  const launch = page.getByRole('button', { name: /职位描述比对/ })

  await expect(launch).toHaveText('职位描述比对', { useInnerText: true })
  await launch.click()

  const panel = page.getByRole('dialog')
  const field = panel.getByLabel('职位描述', { exact: true })

  const description =
    '熟悉 React、TypeScript 和 Vue，能独立开展组件库开发及前端性能优化。'

  const compare = panel.getByRole('button', { name: '开始 AI 比对' })

  await expect(compare).toBeDisabled()
  await expect(panel.getByText(/消耗额度/)).toHaveCount(0)
  await field.fill(description)

  await expect(compare).toHaveAccessibleDescription(
    /职位描述.*简历正文.*消耗额度/,
  )

  await panel.getByRole('button', { name: 'React', exact: true }).click()
  await expect(panel.getByText('“React”的出处')).toBeVisible()
  expect(ai).toBe(0)
  await compare.click()

  await expect(
    panel.getByText('可补充组件的复用范围。', { exact: true }),
  ).toBeVisible()

  await expect(
    panel.getByRole('button', { name: '生成岗位版简历' }),
  ).toBeEnabled()

  expect(payload).toContain('用 React 实现商品检索')
  expect(payload).not.toContain('private-name-for-test')
  await panel.getByRole('button', { name: '查看比对进度' }).click()
  await expect(panel.getByText('核对并展示比对结果')).toBeVisible()
  await expect(panel.getByText(/extractedKeywords/)).toHaveCount(0)
  await panel.getByRole('tab', { name: 'ATS 预览' }).click()

  const text = panel.getByLabel('简历文本')

  await expect(text).toContainText('重构 React 组件库。')
  await expect(text).not.toContainText('<p>')
  await panel.getByLabel('查找简历文字').fill('React')
  await expect(panel.getByText('1 / 2', { exact: true })).toBeVisible()
  await panel.getByLabel('下一处').click()
  await expect(panel.getByText('2 / 2', { exact: true })).toBeVisible()

  await page.evaluate(() => {
    navigator.clipboard.writeText = async (text) => {
      document.body.dataset.copied = text
    }
  })

  await panel.getByRole('button', { name: '复制全文' }).click()

  expect(await page.locator('body').getAttribute('data-copied')).toBe(
    await text.textContent(),
  )

  const download = page.waitForEvent('download')

  await panel.getByText('下载 TXT').click()

  const file = await download

  expect(await readFile(await file.path(), 'utf8')).toBe(
    await text.textContent(),
  )

  await panel.getByRole('tab', { name: '岗位内容参考' }).click()

  const draft = panel.getByLabel('我的草稿')

  await expect(draft).toHaveAccessibleDescription('')
  await panel.getByRole('button', { name: '引用原文' }).click()
  await expect(draft).toHaveValue(/React/)
  await expect(draft).toHaveAccessibleDescription('刷新后草稿会丢失')
  await panel.getByLabel('目标岗位').click()
  await page.getByRole('option', { name: '产品经理' }).click()
  await panel.getByText('加入草稿').click()
  await expect(draft).toHaveValue(/调研方法/)
  await panel.getByRole('tab', { name: '职位描述比对' }).click()
  await expect(field).toHaveValue(description)
  await field.fill('新岗位')

  await expect(
    panel.getByText('可补充组件的复用范围。', { exact: true }),
  ).toHaveCount(0)

  await panel.getByRole('tab', { name: '岗位内容参考' }).click()
  await expect(draft).toHaveValue(/React/)
  expect(state.reads()).toBe(1)
  expect(ai).toBe(1)
  await page.keyboard.press('Escape')
  await expect(launch).toBeFocused()
  await page.reload()
  await launch.click()
  await expect(field).toHaveValue('新岗位')
})

test('批量修改只写勾选字段，取消不保存，报告失败后重试不重复改正文', async ({
  page,
  baseURL,
}) => {
  const { cloud, report, failReport } = await openTools(page, baseURL)

  await page.getByRole('button', { name: /批量应用建议/ }).click()

  const panel = page.getByRole('dialog')
  const review = panel.getByRole('button', { name: '核对修改' })

  await expect(review).toBeDisabled()
  await panel.getByText('全选可用建议').click()

  await expect(
    panel.getByRole('checkbox', { name: '选择核对意向城市' }),
  ).toBeDisabled()

  await review.click()

  const confirmation = page.getByRole('alertdialog')

  await expect(confirmation).toContainText('前端开发工程师')
  await expect(confirmation).not.toContainText('意向城市')
  await page.keyboard.press('Escape')
  await expect(review).toBeFocused()
  expect(cloud.calls).toHaveLength(0)
  failReport(true)
  await review.click()
  await confirmation.getByText('应用 1 条建议').click()
  await expect(panel.getByRole('alert')).toContainText('报告未同步')
  expect(cloud.config.job_intent.jobIntent).toBe('前端开发工程师')
  expect(report.findings.high[0].fix.suggestions[0].fixed).toBe(false)

  const saves = cloud.calls.length

  failReport(false)
  await review.click()
  await confirmation.getByText('应用 1 条建议').click()

  await expect
    .poll(() => report.findings.high[0].fix.suggestions[0].fixed)
    .toBe(true)

  await expect(
    panel.getByRole('checkbox', { name: '选择核对意向岗位' }),
  ).toHaveCount(0)

  expect(cloud.calls.length).toBe(saves)
  expect(cloud.config.job_intent.intentionalCity).toBe('')
  await panel.getByRole('button', { name: /需核对/ }).click()
  await panel.getByRole('button', { name: '调整' }).click()
  await panel.getByRole('textbox').clear()
  await expect(panel.getByRole('textbox')).toBeFocused()
  await panel.getByRole('textbox').fill('杭州')
  await panel.getByRole('checkbox', { name: '选择核对意向城市' }).check()
  await review.click()
  await confirmation.getByText('应用 1 条建议').click()

  await expect(
    panel.getByText('已保存 1 个字段', { exact: true }),
  ).toBeVisible()

  expect(decode(cloud.calls.at(-1)!).job_intent.intentionalCity).toBe('杭州')
  await page.reload()
  await page.getByRole('button', { name: /批量应用建议/ }).click()
  await expect(panel.getByText('没有待处理的建议')).toBeVisible()
})

test('手机抽屉和桌面弹窗可多次关闭和回焦，重开后支持键盘切换', async ({
  page,
  baseURL,
}) => {
  const warnings: string[] = []

  page.on('console', (message) => {
    if (/aria-hidden|DialogContent.*Description/.test(message.text()))
      warnings.push(message.text())
  })

  await openTools(page, baseURL)

  const launch = page.getByRole('button', {
    name: /ATS 预览/,
    includeHidden: true,
  })

  for (const width of [320, 390, 1024]) {
    await page.setViewportSize({ width, height: 760 })

    await page.emulateMedia({
      colorScheme: width === 390 ? 'dark' : 'light',
      reducedMotion: width === 320 ? 'reduce' : 'no-preference',
    })

    for (let round = 0; round < 2; round++) {
      await launch.click()

      const panel = page.getByRole('dialog')

      await expect(panel.getByLabel('简历文本')).toBeVisible()
      await panel.getByRole('tab', { name: 'ATS 预览' }).press('ArrowRight')
      await expect(panel.getByLabel('我的草稿')).toBeVisible()

      expect(
        await panel.evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBeLessThanOrEqual(1)

      await page.keyboard.press('Escape')
      await expect(launch).toBeFocused()
    }

    await launch.click()

    await page
      .getByRole('dialog')
      .getByRole('button', { name: '关闭', exact: true })
      .click()

    await launch.evaluate((element) => (element as HTMLButtonElement).click())
    await expect(page.getByRole('dialog').getByLabel('简历文本')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(launch).toBeFocused()
  }

  expect(warnings).toEqual([])
})

test('读取简历失败仍可起草，重试和不完整的模型回复都不会覆盖输入', async ({
  page,
  baseURL,
}) => {
  let fail = true

  const { cloud } = await openTools(page, baseURL, async () => {
    await page.route('https://p0.invalid/rest/v1/resume_config?*', (route) =>
      fail
        ? route.fulfill({ status: 400, json: { message: '读取失败' } })
        : route.fallback(),
    )
  })

  await page.route('https://p0.invalid/functions/v1/llm-proxy', (route) =>
    route.fulfill({
      contentType: 'text/event-stream',
      body: 'data: {"choices":[{"delta":{"content":"{}"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
    }),
  )

  const panel = page.getByRole('dialog')
  const field = panel.getByLabel('职位描述', { exact: true })
  const start = panel.getByRole('button', { name: '开始 AI 比对' })

  await page.getByRole('button', { name: /职位描述比对/ }).click()
  await expect(panel.getByRole('alert')).toContainText('无法读取简历')
  await field.fill('有 React 项目经验')
  await expect(start).toBeDisabled()
  fail = false
  await panel.getByRole('button', { name: '重试', exact: true }).click()
  await start.click()
  await expect(panel.getByRole('alert')).toContainText('未收到完整的职位分析')
  await expect(page.getByText(/未收到完整的职位分析/)).toHaveCount(1)
  await expect(field).toHaveValue('有 React 项目经验')

  await expect(
    panel.getByRole('button', { name: '重试 AI 比对' }),
  ).toBeEnabled()

  await panel.getByRole('tab', { name: '岗位内容参考' }).click()

  const draft = panel.getByLabel('我的草稿')

  await draft.fill('整理组件的使用场景')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /岗位内容参考/ }).click()
  await expect(draft).toHaveValue('整理组件的使用场景')
  expect(cloud.calls).toHaveLength(0)
})

test('本地简历可直接预览，没有报告时仅引导至开始检测', async ({
  page,
  baseURL,
}) => {
  await signIn(page)
  await openAssistant(page, baseURL)
  await page.evaluate(() => window.assistant.createLocal('本地经历原文'))

  await page.route('https://p0.invalid/rest/v1/ats?*', (route) =>
    route.fulfill({ json: [] }),
  )

  await page.route('https://p0.invalid/rest/v1/resume_config?*', (route) =>
    route.fulfill({ json: [] }),
  )

  let ai = 0

  page.on('request', (request) => {
    if (request.url().includes('/llm-proxy')) ai++
  })

  await page.goto('/optimize')
  await page.getByRole('button', { name: '选择简历' }).click()
  await page.getByRole('button', { name: /本地测试/ }).click()
  await page.getByRole('button', { name: /批量应用建议/ }).click()

  const panel = page.getByRole('dialog')

  await panel.getByRole('button', { name: '前往检测' }).click()
  await expect(page.getByRole('button', { name: '开始检测' })).toBeFocused()
  await page.getByRole('button', { name: /ATS 预览/ }).click()
  await expect(panel.getByLabel('简历文本')).toContainText('本地经历原文')
  expect(ai).toBe(0)
})
