import { test, expect } from '../../support/playwright/test'
import { openAssistant, waitForAssistant } from '../fixtures/assistant/actions'
import { signIn } from '../../support/playwright/auth'
import { decode } from '../fixtures/cloud'
import { openTools } from './optimize-fixture'

for (const width of [390, 1280]) {
  test(
    '岗位改写只在保存时调整本人经历并刷新预览 ' + width,
    async ({ page, baseURL }) => {
      await page.setViewportSize({ width, height: 810 })

      let calls = 0

      page.on('request', (request) => {
        if (request.url().includes('llm-proxy')) calls++
      })

      const { cloud, report } = await openTools(page, baseURL, (c) => {
        c.config.work_experience.items[0].workInfo =
          '<ul><li><p>商品检索。</p></li><li><p>开发 <strong>React</strong> 组件库。</p></li></ul>'
      })

      await page.getByRole('button', { name: /按岗位改写/ }).click()

      const d = page.getByRole('dialog')

      await d
        .getByLabel('职位描述', { exact: true })
        .fill('熟悉 React，有组件库经验')

      await d.getByRole('button', { name: /提到首行/ }).click()

      const editor = d.locator('[contenteditable=true]').first()

      await expect(editor.locator('li').first()).toContainText('React')
      await d.getByRole('tab', { name: 'ATS 预览' }).click()
      await expect(d.getByLabel('简历文本')).toContainText(/商品检索[^]*React/)
      await d.getByRole('tab', { name: /岗位改写/ }).click()
      await expect(editor.locator('li').first()).toContainText('React')
      expect(cloud.calls).toHaveLength(0)
      await d.getByRole('button', { name: '保存到简历' }).click()

      await expect(d.getByLabel('经历原文', { exact: true })).toContainText(
        /React[^]*商品检索/,
      )

      await expect(d.getByRole('button', { name: /提到首行/ })).toHaveCount(0)

      expect(
        cloud.calls.filter((c) => c.p_config.work_experience),
      ).toHaveLength(1)

      expect(
        decode(cloud.calls.at(-1)!).work_experience.items[0].workInfo,
      ).toContain('<strong>React</strong>')

      await d.getByRole('tab', { name: 'ATS 预览' }).click()
      await expect(d.getByLabel('简历文本')).toContainText(/React[^]*商品检索/)
      expect(calls).toBe(0)
      expect(report.findings.high[0].fix.suggestions[0].fixed).toBe(false)
    },
  )
}

test('需要补充成果时只编辑相关原句，其他列表项和格式原样保存', async ({
  page,
  baseURL,
}) => {
  const original =
    '<ul><li><p>保留<strong>加粗</strong>文字。</p></li><li><p>梳理页面状态。</p></li><li><p>优化首屏加载。</p></li></ul>'

  const { report, cloud } = await openTools(page, baseURL, (c) => {
    c.config.work_experience.items[0].workInfo = original
  })

  const issue = report.findings.high[0]

  issue.title = '工作描述缺乏量化成果'
  issue.fix.suggestions[0] = {
    ...issue.fix.suggestions[0],
    valueType: 'html_string',
    locate: {
      path: 'work_experience.items.0.workInfo',
      entryId: cloud.config.work_experience.items[0].entryId,
      sectionLabel: '工作经历',
      fieldLabel: '工作描述',
      itemLabel: '工作 1',
    },
    before: original,
    after: original
      .replace('状态。', '状态（待补充：百分比）。')
      .replace('加载。', '加载（待补充：具体毫秒）。'),
  }
  report.findings.medium = []
  await page.reload()
  await page.getByRole('button', { name: /修改建议/ }).click()

  const d = page.getByRole('dialog')

  await expect(d.getByRole('textbox')).toHaveCount(0)
  await expect(d).toContainText('梳理页面状态。')
  await expect(d).toContainText('优化首屏加载。')
  await expect(d).not.toContainText(/任选一句|写清改进前后的变化/)
  await expect(d).not.toContainText(/待补充|保留加粗|全选|需核对|工作 1/)
  await expect(d.getByRole('checkbox')).toHaveCount(0)

  const save = d.getByRole('button', { name: '保存到简历' })
  const first = d.getByRole('button', { name: '改写这句，原句 1' })
  const second = d.getByRole('button', { name: '改写这句，原句 2' })
  const input = d.getByLabel('修改第2句')

  await expect(save).toHaveCount(0)
  await second.press('Enter')
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('优化首屏加载。')
  await expect(d.getByRole('textbox')).toHaveCount(1)
  await d.getByRole('button', { name: '取消改写第2句' }).click()
  await expect(second).toBeFocused()
  await second.click()
  await input.clear()
  await expect(input).toBeFocused()
  await expect(input).toHaveAttribute('aria-invalid', 'true')
  await expect(d.getByText(/这句不能为空/)).toBeVisible()
  await input.fill('待补充：耗时')
  await expect(save).toBeDisabled()
  await input.fill('优化首屏加载，移除重复请求。')
  await expect(save).toBeEnabled()
  await input.fill('优化首屏加载。')
  await expect(save).toHaveCount(0)
  await expect(input).toBeFocused()
  await input.fill('优化首屏加载，移除重复请求。')
  await expect(d.getByRole('status')).toContainText('已改 1 句')
  await first.click()
  await d.getByLabel('修改第1句').fill('梳理页面状态，统一异常处理。')
  await expect(d.getByRole('status')).toContainText('已改 2 句')
  await d.getByRole('button', { name: '还原第1句' }).click()
  await expect(first).toBeFocused()
  await expect(input).toHaveValue('优化首屏加载，移除重复请求。')
  await expect(d.getByRole('status')).toContainText('已改 1 句')
  await d.getByRole('tab', { name: 'ATS 预览' }).click()
  await d.getByRole('tab', { name: '修改建议' }).click()
  await expect(input).toHaveValue('优化首屏加载，移除重复请求。')
  expect(cloud.calls).toHaveLength(0)
  await save.click()
  await expect(d.getByText('已保存到简历')).toBeVisible()

  expect(decode(cloud.calls.at(-1)!).work_experience.items[0].workInfo).toBe(
    original.replace('加载。', '加载，移除重复请求。'),
  )

  expect(report.findings.high[0].fix.suggestions[0].fixed).toBe(true)
})

test('相同原文的经历换序，保存草稿时拒绝覆盖其他经历', async ({
  page,
  baseURL,
}) => {
  const { cloud } = await openTools(page, baseURL, (c) => {
    const entries = c.config.work_experience.items

    entries.push({
      ...entries[0],
      entryId: 'other-id',
      companyName: '别家公司',
    })
  })

  await page.getByRole('button', { name: /按岗位改写/ }).click()

  const d = page.getByRole('dialog')

  await d.getByRole('button', { name: '编辑经历' }).click()

  const editor = d.locator('[contenteditable=true]').first()

  await editor.fill('我亲手写的描述')
  cloud.config.work_experience.items.reverse()
  await d.getByRole('button', { name: '保存到简历' }).click()
  await expect(d.getByRole('alert')).toContainText(/经历已变化/)
  await expect(editor).toHaveText('我亲手写的描述')
  expect(cloud.calls.filter((c) => c.p_config.work_experience)).toHaveLength(0)

  for (const call of cloud.calls)
    expect(decode(call).work_experience.items[0].workInfo).not.toContain(
      '我亲手写的描述',
    )
})

test('不先跑比对也能定制，只有新简历包含 AI 改写，手动草稿不发送', async ({
  page,
  baseURL,
}) => {
  await signIn(page)
  await openAssistant(page, baseURL)

  const original = await page.evaluate(async () => {
    await window.assistant.createLocal(
      '曾负责前端组件开发',
      '<p>使用 React 开发搜索页面</p>',
      '前端开发',
    )

    return (await window.assistant.localRows())[0]
  })

  const item = original.data.work_experience!.items[0]

  const changes = [
    {
      section: 'job_intent',
      fieldPath: 'content',
      itemId: 'whole',
      before: '前端开发',
      after: '前端工程师',
    },
    {
      section: 'self_evaluation',
      fieldPath: 'content',
      itemId: 'whole',
      before: '曾负责前端组件开发',
      after: '负责前端组件开发',
    },
    {
      section: 'work_experience',
      fieldPath: 'description',
      itemId: item.entryId,
      before: item.workInfo,
      after: '<p>用 React 实现搜索页面</p>',
    },
  ].map((c) => ({ ...c, matchedKeywords: ['前端'], reason: '精简描述' }))

  await page.route('https://p0.invalid/rest/v1/ats?*', (r) =>
    r.fulfill({ json: [] }),
  )

  await page.route('https://p0.invalid/rest/v1/resume_config?*', (r) =>
    r.fulfill({ json: [] }),
  )

  const payloads: string[] = []

  await page.route('https://p0.invalid/functions/v1/llm-proxy', (r) => {
    payloads.push(r.request().postData() ?? '')

    const result =
      payloads.length === 1
        ? { keywords: ['React', '搜索', '前端'] }
        : { changes }

    const chunk = {
      choices: [
        { delta: { content: JSON.stringify(result) }, finish_reason: 'stop' },
      ],
    }

    return r.fulfill({
      contentType: 'text/event-stream',
      body: 'data: ' + JSON.stringify(chunk) + '\n\ndata: [DONE]\n\n',
    })
  })

  await page.goto('/optimize')
  await page.getByRole('button', { name: '选择简历' }).click()
  await page.getByRole('button', { name: /本地测试/ }).click()
  await page.getByRole('button', { name: /按岗位改写/ }).click()

  const panel = page.getByRole('dialog')

  await panel
    .getByLabel('职位描述', { exact: true })
    .fill(
      '前端开发，负责商品搜索页面的研发和日常维护，熟悉 React 与 TypeScript。',
    )

  await panel.getByRole('button', { name: '编辑经历' }).click()
  await panel.locator('[contenteditable=true]').first().fill('未提交的草稿')
  expect(payloads).toHaveLength(0)
  await panel.getByRole('button', { name: '生成岗位版简历' }).click()

  await expect(page.getByText('岗位版本已保存', { exact: true })).toBeVisible({
    timeout: 12000,
  })

  expect(payloads).toHaveLength(2)
  expect(payloads.join('')).not.toContain('未提交的草稿')
  await page.goto('/tests/browser/fixtures/assistant/assistant.html')
  await waitForAssistant(page)

  const rows = await page.evaluate(() => window.assistant.localRows())

  expect(rows).toHaveLength(2)

  expect(rows.find((r) => r.resume_id === original.resume_id)?.data).toEqual(
    original.data,
  )

  const copy = rows.find((r) => r.parent_resume_id === original.resume_id)

  expect(copy?.derived_status).toBe('ready')
  expect(copy?.data.work_experience?.items[0].workInfo).toBe(changes[2].after)
  expect(copy?.data.job_intent?.jobIntent).toBe('前端工程师')
})

test('单句补充后须勾选才批量保存，报告失败回滚后重试', async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })

  const { report, cloud, failReport, expectRolledBack } = await openTools(
    page,
    baseURL,
  )

  const issue = report.findings.medium[0]
  const before = cloud.config.work_experience.items[0].workInfo

  issue.title = '补充组件库的使用场景'
  issue.fix.suggestions[0] = {
    ...issue.fix.suggestions[0],
    valueType: 'html_string',
    locate: {
      path: 'work_experience.items.0.workInfo',
      entryId: cloud.config.work_experience.items[0].entryId,
      sectionLabel: '工作经历',
      fieldLabel: '工作描述',
      itemLabel: '工作 1',
    },
    before,
    after: before.replace('组件库。', '组件库（待补充：使用场景）。'),
  }

  await page.reload()
  await page.getByRole('button', { name: /修改建议/ }).click()

  const panel = page.getByRole('dialog')
  const button = (name: string) => panel.getByRole('button', { name })

  await button('多选').click()

  const checkbox = panel.getByRole('checkbox', { name: /组件库/ })
  const apply = button('应用所选修改')

  await expect(checkbox).toBeDisabled()
  await expect(panel).not.toContainText('任选一句')
  await button('改写这句').click()
  await panel.getByLabel('修改第1句').fill('重构 React 组件库，用于商品检索。')
  await expect(checkbox).toBeEnabled()
  await expect(apply).toBeDisabled()
  await checkbox.check()
  failReport(true)
  await apply.click()
  await expect(panel.getByRole('alert')).toBeVisible()
  expectRolledBack()
  expect(report.findings.medium[0].fix.suggestions[0].fixed).toBe(false)

  failReport(false)
  await apply.click()
  await expect(panel.getByText(issue.title)).toHaveCount(0)

  const patches = cloud.calls.filter(
    (call) => Object.keys(call.p_config).length,
  )

  expect(patches).toHaveLength(1)
  expect(Object.keys(patches[0].p_config)).toEqual(['work_experience'])

  expect(decode(patches[0]).work_experience.items[0].workInfo).toBe(
    before.replace('组件库。', '组件库，用于商品检索。'),
  )

  expect(report.findings.medium[0].fix.suggestions[0].fixed).toBe(true)
  expect(report.findings.high[0].fix.suggestions[0].fixed).toBe(false)
})
