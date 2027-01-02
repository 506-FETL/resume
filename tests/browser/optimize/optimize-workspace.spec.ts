import { expect, test } from '../../support/playwright/test'
import { openTools } from './optimize-fixture'
import { decode } from '../fixtures/cloud'
import { ownerId } from '../../support/playwright/auth'

test('原文和问题双向定位，保存失败整笔回滚，重试后正文与报告一起提交', async ({
  page,
  baseURL,
}) => {
  const { cloud, report, failReport, expectRolledBack, reads } =
    await openTools(page, baseURL)

  const source = page.getByRole('region', { name: '简历原文' })
  const panel = page.getByRole('region', { name: '修改建议' })
  const job = source.getByRole('button', { name: /意向岗位/ })
  const city = source.getByRole('button', { name: /意向城市/ })
  const progress = page.getByRole('progressbar', { name: '问题处理进度' })

  await expect(job).toHaveAttribute('aria-pressed', 'false')
  await expect(progress).toHaveAttribute('aria-valuenow', '0')
  await city.click()

  await expect(
    panel.getByRole('button', { name: /核对意向城市/ }),
  ).toBeFocused()

  await expect(panel.getByRole('button', { name: '应用修改' })).toBeDisabled()
  await expect(city).toHaveAttribute('aria-pressed', 'true')
  await panel.getByRole('button', { name: /核对意向岗位/ }).click()
  await expect(job).toHaveAttribute('aria-pressed', 'true')

  await panel
    .locator('[data-slot="collapsible-content"][data-state="open"]')
    .evaluate(async (element) => {
      await Promise.all(
        element.getAnimations().map((animation) => animation.finished),
      )
    })

  await panel.getByRole('button', { name: '编辑', exact: true }).click()

  const input = panel.getByRole('textbox', { name: '修改意向岗位' })

  await input.fill('全栈开发')
  await panel.getByRole('button', { name: '取消' }).click()
  expect(cloud.calls).toHaveLength(0)
  await panel.getByRole('button', { name: '编辑', exact: true }).click()
  await expect(input).toHaveValue('前端开发工程师')
  await input.fill('前端工程师')
  failReport(true)
  await panel.getByRole('button', { name: '应用修改' }).click()
  await expect(panel.getByRole('alert')).toBeVisible()
  await expect(progress).toHaveAttribute('aria-valuenow', '0')
  expectRolledBack()
  expect(report.findings.high[0].fix.suggestions[0].fixed).toBe(false)

  failReport(false)
  await panel.getByRole('button', { name: '应用修改' }).click()
  await expect(progress).toHaveAttribute('aria-valuenow', '50')

  expect(
    cloud.calls.filter((call) => Object.keys(call.p_config).length),
  ).toHaveLength(1)

  await expect(
    page.getByRole('heading', { name: '上次检测评分' }),
  ).toBeVisible()

  await expect(
    page.getByRole('meter', { name: '上次检测 ATS 评分' }),
  ).toHaveAttribute('aria-valuenow', '78')

  expect(report.findings.high[0].fix.suggestions[0].after).toBe('前端工程师')
  await expect(city).toHaveAttribute('aria-pressed', 'true')
  await panel.getByRole('button', { name: '补充内容' }).click()

  const text = panel.getByRole('textbox')

  await text.fill('杭州')
  await panel.getByRole('button', { name: '应用修改' }).click()
  await expect(progress).toHaveAttribute('aria-valuenow', '100')
  await expect(source).toContainText('杭州')
  expect(decode(cloud.calls.at(-1)!).job_intent.intentionalCity).toBe('杭州')
  await page.getByRole('button', { name: 'ATS 预览' }).click()

  await expect(page.getByRole('dialog').getByLabel('简历文本')).toContainText(
    '前端工程师',
  )

  await page.keyboard.press('Escape')
  expect(reads()).toBeGreaterThan(1)
  await page.reload()
  await expect(source).toContainText('前端工程师')
  await expect(progress).toHaveAttribute('aria-valuenow', '100')
})

test('诊断概览的刻度环显示当前报告分数，减少动效时直接到位', async ({
  page,
  baseURL,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })

  const { report } = await openTools(page, baseURL)
  const dial = page.getByRole('meter', { name: '简历 ATS 评分' })

  await expect(dial).toHaveAttribute('aria-valuenow', '78')
  await expect(dial).toHaveText('78')
  await expect(dial.locator('mask circle[stroke-dasharray]')).toHaveCount(1)

  const progress = () =>
    dial
      .locator('circle[stroke="currentColor"]')
      .evaluate((node) => parseFloat(getComputedStyle(node).strokeDasharray))

  expect(await progress()).toBe(0.78)
  report.summary.overall_score = 0
  await page.reload()
  await expect(dial).toHaveText('0')
  expect(await progress()).toBe(0)
})

test('评分详情、原文和修改详情可用键盘切换，取消不改报告', async ({
  page,
  baseURL,
}) => {
  const { cloud, report } = await openTools(page, baseURL)

  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 800 })

    await page.emulateMedia({
      reducedMotion: width === 320 ? 'reduce' : 'no-preference',
      colorScheme: width === 390 ? 'dark' : 'light',
    })

    await page.getByRole('button', { name: '评分详情' }).press('Enter')
    await expect(page.getByRole('heading', { name: '五维评分' })).toBeVisible()

    const tips = page.getByRole('button', { name: 'ATS 排版建议' })

    await expect(tips).toHaveAttribute('aria-expanded', 'false')
    await tips.press('Enter')

    await expect(
      page.getByText('复杂图形或双栏布局可能影响 ATS 解析。'),
    ).toBeVisible()

    await tips.press('Enter')
    await page.getByRole('button', { name: '收起详情' }).press('Enter')

    if (width < 1024) {
      await page.getByRole('tab', { name: '简历原文' }).click()
      await page.getByRole('button', { name: /意向岗位，核对意向岗位/ }).click()
    }

    const launcher = page.getByRole('button', { name: '查看详情', exact: true })
    const dialog = page.getByRole('dialog')

    for (let round = 0; round < 2; round++) {
      await launcher.click()

      await expect(
        dialog.getByText('前端开发工程师', { exact: true }),
      ).toBeVisible()

      await page.keyboard.press('Escape')
      await expect(launcher).toBeFocused()
    }

    await launcher.click()
    await dialog.getByRole('button', { name: '取消' }).click()
    await launcher.evaluate((element) => (element as HTMLButtonElement).click())
    await expect(dialog.getByRole('tab', { name: '修改对比' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(launcher).toBeFocused()

    expect(
      await page.evaluate(() => document.body.scrollWidth),
    ).toBeLessThanOrEqual(width)
  }

  expect(report.findings.high[0].fix.suggestions[0].fixed).toBe(false)
  expect(cloud.calls).toHaveLength(0)
})

test('原文读取失败仍能查看报告，恢复后过期建议不可覆盖现有内容', async ({
  page,
  baseURL,
}) => {
  let offline = true

  const { cloud } = await openTools(page, baseURL, async (cloud) => {
    cloud.config.job_intent.jobIntent = '项目经理'

    await page.route('https://p0.invalid/rest/v1/resume_config?*', (r) =>
      offline
        ? r.fulfill({ status: 400, json: { message: '读取失败' } })
        : r.fallback(),
    )
  })

  const source = page.getByRole('region', { name: '简历原文' })
  const panel = page.getByRole('region', { name: '修改建议' })

  await expect(source.getByRole('alert')).toContainText('无法读取')
  await expect(panel.getByRole('button', { name: '应用修改' })).toBeDisabled()
  await page.setViewportSize({ width: 390, height: 800 })
  await expect(panel.getByRole('alert')).toContainText('无法读取')
  offline = false
  await panel.getByRole('button', { name: '重试' }).click()
  await page.getByRole('tab', { name: '简历原文' }).click()
  await expect(source).toContainText('项目经理')
  await page.getByRole('tab', { name: /待处理/ }).click()
  await expect(panel.getByText('原文已变化，请重新检测。')).toBeVisible()
  await expect(panel.getByRole('button', { name: '应用修改' })).toHaveCount(0)
  expect(cloud.calls).toHaveLength(0)
})

test('重复经历按原下标定位，只修改命中证据的那一条富文本', async ({
  page,
  baseURL,
}) => {
  const { cloud, report } = await openTools(page, baseURL, ({ config }) => {
    const work = config.work_experience.items[0]

    config.work_experience.items.push(
      {
        ...work,
        entryId: 'hidden-entry',
        companyName: '隐藏公司',
        hidden: true,
      },
      { ...work, entryId: 'visible-entry', companyName: '山间科技' },
    )
  })

  const before = cloud.config.work_experience.items[2].workInfo
  const finding = report.findings.high[0]

  const locate = {
    path: 'work_experience.items[2].workInfo',
    entryId: cloud.config.work_experience.items[2].entryId,
    sectionLabel: '工作经历',
    itemLabel: '工作 3',
    fieldLabel: '工作描述',
  }

  finding.locate = locate
  finding.title = '补充组件库的具体工作'
  finding.why.evidence = [
    { text: '重构 React 组件库', rawValue: before, locate },
  ]

  Object.assign(finding.fix.suggestions[0], {
    locate,
    kind: 'replace_text',
    valueType: 'html_string',
    before,
    after: '<p>整理组件库。</p>',
  })

  await page.reload()

  const source = page.getByRole('region', { name: '简历原文' })
  const panel = page.getByRole('region', { name: '修改建议' })
  const hit = source.locator('mark')
  const paragraph = source.getByRole('button', { name: /工作描述/ })

  await expect(paragraph).toBeVisible()
  await expect(hit).toHaveCount(0)
  await paragraph.click()
  await expect(hit).toHaveText('重构 React 组件库')
  await expect(source).not.toContainText('隐藏公司')

  await expect(paragraph).toHaveAttribute(
    'data-path',
    'work_experience.items.2.workInfo',
  )

  await expect(paragraph).toHaveCSS('border-left-width', '0px')
  await expect(paragraph).toHaveCSS('padding-left', '0px')
  await expect(paragraph).toHaveCSS('text-decoration-line', 'none')

  const note = paragraph.locator('svg')
  const marker = await note.boundingBox()
  const quote = await hit.boundingBox()

  expect(marker!.x + marker!.width).toBeLessThan(quote!.x)

  expect(
    Math.abs(marker!.y + marker!.height / 2 - quote!.y - quote!.height / 2),
  ).toBeLessThan(3)

  await panel.getByRole('button', { name: '编辑', exact: true }).click()

  const editor = panel.locator('[contenteditable="true"]').first()
  const replacement = '维护 React 组件库并编写接入文档。'

  await expect(editor).toBeVisible()
  await editor.fill(replacement)
  await panel.getByRole('button', { name: '应用修改' }).click()
  await expect(source).toContainText(replacement)

  await expect
    .poll(() => report.findings.high[0].fix.suggestions[0].fixed)
    .toBe(true)

  const saved = decode(cloud.calls.at(-1)!).work_experience.items

  expect(saved[0].workInfo).toBe(before)
  expect(saved[1].workInfo).toBe(before)
  expect(saved[2].workInfo).toContain(replacement)
})

test('手动勾选清单单独保存，失败时回滚，不改正文和问题进度', async ({
  page,
  baseURL,
}) => {
  const { report, cloud, failReport } = await openTools(page, baseURL)

  report.fixChecklist.push({
    id: 'manual',
    option: 'required',
    title: '核对意向岗位',
    isDone: false,
  })

  await page.reload()

  const trigger = page.getByRole('button', { name: '修复清单' })
  const checkbox = page.getByRole('checkbox', { name: '核对意向岗位' })
  const progress = page.getByRole('progressbar', { name: '问题处理进度' })

  await trigger.press('Enter')
  await checkbox.click()
  await expect(checkbox).toBeChecked()
  await expect.poll(() => report.fixChecklist[0].isDone).toBe(true)
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await page.reload()
  await trigger.click()
  await expect(checkbox).toBeChecked()
  failReport(true)

  const response = page.waitForResponse(
    (r) =>
      r.url().endsWith('/rpc/set_ats_checklist_progress') && r.status() === 400,
  )

  await checkbox.click()
  await response
  await expect(checkbox).toBeEnabled()
  await expect(checkbox).toBeChecked()
  expect(report.fixChecklist[0].isDone).toBe(true)
  await expect(progress).toHaveAttribute('aria-valuenow', '0')
  expect(cloud.calls).toHaveLength(0)
})

test('从岗位进入优化只读关联简历，不额外查询账户最新报告', async ({
  page,
  baseURL,
}) => {
  const { report } = await openTools(page, baseURL)
  const id = '00000000-0000-4000-8000-000000000014'
  const reads: string[] = []

  await page.route('**/rest/v1/company?*', (route) =>
    route.fulfill({
      json: {
        id,
        user_id: ownerId,
        company: '青山科技',
        position: '前端开发',
        resume_id: report.resume_id,
        resume: report.resume,
      },
    }),
  )

  page.on('request', (request) => {
    const url = new URL(request.url())

    if (request.method() !== 'GET') return
    if (
      url.pathname === '/rest/v1/ats' ||
      url.searchParams.has('reports.limit')
    )
      reads.push(url.searchParams.get('resume_id') ?? 'latest')
  })

  await page.goto('/optimize?jobId=' + id)
  await expect(page.getByRole('button', { name: /修改建议/ })).toBeVisible()
  expect(reads).toEqual(['eq.' + report.resume_id])
})

test('个人连接在检测和改写时标明接收方和计费，平台点数不混用', async ({
  page,
  baseURL,
}) => {
  await openTools(page, baseURL, async () => {
    await page.route('**/rest/v1/ai_connections*', (route) =>
      route.fulfill({
        json: [
          {
            active: true,
            base_url: 'https://model.example.org/v1',
            name: '个人服务',
          },
        ],
      }),
    )
  })

  await expect(
    page.getByText(/model\.example\.org.*由服务商计费/),
  ).toBeVisible()

  await expect(
    page.getByRole('button', { name: '重新检测' }),
  ).not.toContainText('点')

  await page.getByRole('button', { name: /按岗位改写/ }).click()

  const dialog = page.getByRole('dialog')

  await dialog
    .getByLabel('职位描述', { exact: true })
    .fill(
      '交互设计师，要求有协作平台开发和客户研究经验，并能熟练使用设计工具。',
    )

  await expect(dialog).toContainText(/model\.example\.org.*由服务商计费/)
  await expect(dialog).not.toContainText('消耗额度')
})
