import { test, expect } from '@playwright/test'
import { openAssistant, signIn } from './page'

const api = 'https://p0.invalid/rest/v1/'
const rpc = api + 'rpc/'

const jobs = {
  total: 3,
  applied: 3,
  stages: { offer: 1 },
  pending: 0,
  firstPendingId: null,
  focusedCount: 0,
  focused: [],
  followUps: [],
  nextInterview: null,
  recent: [
    {
      id: 'a',
      company: '青山',
      position: '前端开发',
      updated_at: new Date().toISOString(),
    },
  ],
  weeklyApplies: [1, 0, 0, 0, 0, 0, 0],
}

test.beforeEach(async ({ page, baseURL }) => {
  await signIn(page)
  await openAssistant(page, baseURL)

  await page.route(api + 'dashboard_resume_cards?*', (route) =>
    route.fulfill({
      json: [],
      headers: {
        'content-range': '*/0',
        'access-control-expose-headers': 'content-range',
      },
    }),
  )

  await page.route(api + 'resume_config_versions?*', (route) =>
    route.fulfill({ json: [] }),
  )

  await page.route(rpc + 'get_workspace_job_summary', (route) =>
    route.fulfill({ json: jobs }),
  )

  await page.route(rpc + 'get_dashboard_ats_summary', (route) =>
    route.fulfill({
      json: {
        assessed_count: 2,
        scored_count: 2,
        score_sum: 168,
        pending_count: 7,
      },
    }),
  )

  await page.route(rpc + 'get_dashboard_ats_trend', (route) =>
    route.fulfill({
      json: [
        { created_at: '2026-06-01', overall_score: 77 },
        { created_at: '2026-06-03', overall_score: 91 },
      ],
    }),
  )

  await page.route(rpc + 'get_dashboard_version_edits', (route) =>
    route.fulfill({ json: [0, 0, 0, 0, 0, 0, 0] }),
  )
})

test('两份同名简历并排，空提醒一行可展开，图表和动态并列', async ({ page }) => {
  const { first, savedAt } = await page.evaluate(async () => ({
    first: await window.assistant.createLocal('第一份'),
    savedAt: Date.now(),
  }))

  // 同一毫秒内更新的卡片会按随机主键排序。
  await page.waitForFunction((time) => Date.now() > time, savedAt)

  const second = await page.evaluate(() =>
    window.assistant.createLocal('第二份'),
  )

  await page.goto('/workspace')

  const cards = page
    .getByRole('region', { name: '最近简历' })
    .getByRole('article')

  await expect(cards).toHaveCount(2)
  await expect(cards.getByRole('heading', { level: 2 })).toHaveCount(2)

  const week = page.getByRole('region', { name: '本周活跃度' })

  const monday = week.getByRole('button', {
    name: /周一.*编辑 0 次.*投递 1 次/,
  })

  await expect(week.getByRole('button')).toHaveCount(7)
  await expect(week.locator('[data-activity-cell]')).toHaveCount(35)
  await expect(week.locator('[data-activity-cell="active"]')).toHaveCount(1)
  await monday.press('Enter')
  await expect(page.getByRole('dialog')).toContainText('投递 1 次')
  await page.keyboard.press('Escape')
  await expect(monday).toBeFocused()

  const reminders = page.getByRole('button', { name: /求职提醒.*暂无提醒/ })

  await expect(reminders).toHaveAttribute('aria-expanded', 'false')
  await reminders.press('Enter')

  await expect(
    page.getByRole('link', { name: '查看全部重点关注' }),
  ).toHaveAttribute('href', '/tracker?focus=1')

  await reminders.press('Space')
  await expect(page.getByText('暂无已安排的面试')).toBeHidden()

  const trend = page.getByRole('tab', { name: 'ATS 分数趋势' })
  const stages = page.getByRole('tab', { name: '岗位分布' })

  await expect(trend).toHaveAttribute('aria-selected', 'true')
  await trend.press('ArrowRight')
  await expect(stages).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('tabpanel', { name: '岗位分布' })).toBeVisible()
  await expect(page.getByText('84', { exact: true })).toBeVisible()

  await expect(page.locator('[data-resume-preview-state="ready"]')).toHaveCount(
    2,
    { timeout: 15000 },
  )

  for (const width of [1440, 1024, 733, 390, 320]) {
    await page.setViewportSize({ width, height: 844 })

    const rects = await cards.evaluateAll((nodes) =>
      nodes.map((node) => node.getBoundingClientRect().toJSON()),
    )

    expect(rects[0].y).toBeCloseTo(rects[1].y, 0)
    expect(rects[0].right).toBeLessThanOrEqual(rects[1].x)

    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width)

    if (width >= 1280) {
      const history = await page
        .getByRole('heading', { name: '最近动态' })
        .boundingBox()

      expect(
        Math.abs(history!.y - (await trend.boundingBox())!.y),
      ).toBeLessThan(20)
    }
  }

  await page.emulateMedia({ reducedMotion: 'reduce' })

  for (const [index, id, action] of [
    [1, first, '检查并导出'],
    [0, second, '继续编辑'],
  ] as const) {
    await cards
      .nth(index)
      .getByRole('button', { name: action, exact: true })
      .click()

    await expect(page).toHaveURL(
      index ? /\/resume\/editor\?check=1/ : /\/resume\/editor$/,
    )

    expect(
      await page.evaluate(
        () =>
          JSON.parse(localStorage.getItem('current-resume-storage')!).state
            .resumeId,
      ),
    ).toBe(id)

    if (index) await page.goto('/workspace')
  }
})

test('仅有岗位时直接查看面试，ATS 失败不隐藏已到的数据', async ({ page }) => {
  await page.route(rpc + 'get_workspace_job_summary', (route) =>
    route.fulfill({
      json: {
        ...jobs,
        nextInterview: {
          job_id: 'a',
          round_id: 'r',
          company: '青山',
          position: '前端开发',
          label: '第二轮',
          start_date: '2026-12-24',
        },
      },
    }),
  )

  await page.route(
    rpc + 'get_dashboard_ats_summary',
    (route) => route.fulfill({ status: 503, json: { message: '暂不可用' } }),
    { times: 1 },
  )

  await page.goto('/workspace')

  await expect(
    page.getByRole('heading', { name: '写第一份简历' }),
  ).toBeVisible()

  await expect(
    page.getByRole('link', { name: /青山.*第二轮/ }),
  ).toHaveAttribute('href', /interview/)

  await expect(page.getByRole('link', { name: /更新了岗位/ })).toBeVisible()

  await page
    .getByRole('status')
    .filter({ hasText: 'ATS 检测' })
    .getByRole('button', { name: '重试' })
    .click()

  await expect(page.getByText('84', { exact: true })).toBeVisible()
})

test('单份简历和浅色周图，平均分仅首次可见时转动，减少动效直接到位', async ({
  page,
}) => {
  await page.emulateMedia({
    colorScheme: 'light',
    reducedMotion: 'no-preference',
  })

  await page.setViewportSize({ width: 390, height: 650 })
  await page.evaluate(() => window.assistant.createLocal('周报'))
  await page.goto('/workspace')

  const meter = page.getByRole('meter', { name: '平均 ATS 分' })
  const arc = meter.locator('circle[stroke="currentColor"]')

  const progress = () =>
    arc.evaluate((node) => parseFloat(getComputedStyle(node).strokeDasharray))

  await expect(meter).toHaveAttribute('aria-valuenow', '84')
  await expect(page.getByRole('article')).toHaveCount(1)
  await expect.poll(progress).toBe(0)
  await meter.scrollIntoViewIfNeeded()
  await expect.poll(progress, { intervals: [30, 50, 75] }).toBeGreaterThan(0)
  expect(await progress()).toBeLessThan(0.84)
  await expect.poll(progress).toBe(0.84)
  await page.getByRole('heading', { name: '最近简历' }).scrollIntoViewIfNeeded()
  await meter.scrollIntoViewIfNeeded()
  expect(await progress()).toBe(0.84)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.reload()
  await expect(meter).toHaveAttribute('aria-valuenow', '84')
  expect(await progress()).toBe(0.84)

  await page
    .getByRole('article')
    .getByRole('button', { name: /编辑《/ })
    .click()

  await expect(page).toHaveURL(/\/resume\/editor$/)
})

test('长名称不挤出手机屏幕，预览可单独重试，五条动态与图表收齐', async ({
  page,
}) => {
  const id = '00000000-0000-4000-8000-000000000040'
  const now = new Date().toISOString()

  const card = {
    resume_id: id,
    created_at: now,
    updated_at: now,
    display_name: '产品研发中心前端工程师（用户体验与可视化平台）',
    template_binding: {
      source: 'official',
      templateId: 'default',
      templateVersion: 3,
    },
  }

  let requests = 0

  await page.route(api + 'dashboard_resume_cards?*', (route) =>
    route.fulfill({
      json: [card],
      headers: {
        'content-range': '0-0/1',
        'access-control-expose-headers': 'content-range',
      },
    }),
  )

  await page.route(api + 'resume_config?*', (route) => {
    requests++

    return route.fulfill(
      requests === 1
        ? { status: 403, json: { message: '暂不可用' } }
        : { json: [{ ...card, self_evaluation: { content: '界面设计' } }] },
    )
  })

  await page.route(api + 'resume_config_versions?*', (route) =>
    route.fulfill({
      json: [1, 2, 3, 4].map((version_no) => ({
        resume_id: id,
        version_no,
        created_at: now,
        resume: { display_name: '前端工程师' },
      })),
    }),
  )

  await page.evaluate(() => window.assistant.createLocal('项目经历'))
  await page.setViewportSize({ width: 320, height: 760 })
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
  await page.goto('/workspace')

  const retry = page.getByRole('article').getByRole('button', { name: '重试' })

  await expect(retry).toBeInViewport({ ratio: 1 })
  await retry.click()

  await expect(page.locator('[data-resume-preview-state="ready"]')).toHaveCount(
    2,
    { timeout: 15000 },
  )

  const edits = page.getByRole('button', { name: '继续编辑' })

  await expect(edits).toHaveCount(2)

  expect((await edits.first().boundingBox())!.y).toBeCloseTo(
    (await edits.last().boundingBox())!.y,
    0,
  )

  const week = page.getByRole('region', { name: '本周活跃度' })

  await week.scrollIntoViewIfNeeded()

  await expect(
    week.locator('[data-activity-cell="empty"]').first(),
  ).toBeVisible()

  const shortcuts = page.getByRole('navigation', { name: '快捷操作' })

  await expect(shortcuts.getByRole('link')).toHaveCount(4)

  await expect(
    shortcuts.getByRole('link', { name: '职业档案' }),
  ).toHaveAttribute('href', '/experience')

  await expect(
    page.getByRole('region', { name: '最近动态' }).getByRole('link'),
  ).toHaveCount(5)

  await page.setViewportSize({ width: 1360, height: 1100 })

  const plot = page.getByRole('tabpanel').locator('[data-slot=chart]')

  await expect(plot).toBeVisible()

  await expect
    .poll(async () => {
      const graph = await plot.boundingBox()
      const links = await shortcuts.boundingBox()

      return Math.abs(graph!.y + graph!.height - (links!.y + links!.height))
    })
    .toBeLessThan(8)

  await page.getByRole('button', { name: '切换导航栏' }).click()
  await expect(page.getByRole('article').first()).toBeInViewport()
  await expect(page.getByRole('article').last()).toBeInViewport()
  expect(requests).toBe(2)
})
