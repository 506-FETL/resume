import { checkWorkspaceLayout } from './workspace-layout'
import { test, expect } from '../../support/playwright/test'
import { openAssistant } from '../fixtures/assistant/actions'
import { signIn } from '../../support/playwright/auth'

const api = 'https://p0.invalid/rest/v1/'
const rpc = api + 'rpc/'

const jobs = {
  total: 3,
  applied: 3,
  stages: { offer: 1 },
  pending: 0,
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

const insights = {
  jobs,
  ats: { assessed_count: 2, scored_count: 2, score_sum: 168, pending_count: 7 },
  trend: [
    { created_at: '2026-06-01', overall_score: 77 },
    { created_at: '2026-06-03', overall_score: 91 },
  ],
  versions: [],
  weeklyEdits: [0, 0, 0, 0, 0, 0, 0],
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

  await page.route(rpc + 'get_workspace_insights', (route) => {
    const selected: (keyof typeof insights)[] = route
      .request()
      .postDataJSON().p_sections

    return route.fulfill({
      json: Object.fromEntries(selected.map((key) => [key, insights[key]])),
    })
  })
})

test('同名简历在桌面并排预览、手机逐行显示，编辑与检查各自对应原稿', async ({
  page,
}) => {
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

  await checkWorkspaceLayout(page, cards, trend)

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

test('批量统计接口不可用时，五项分别报错，只重试选中的统计', async ({
  page,
}) => {
  const reads: string[] = []

  page.on('request', (request) => {
    const url = request.url()

    if (!url.startsWith(api)) return

    const name = new URL(url).pathname.split('/').at(-1)!

    if (
      name.startsWith('get_dashboard_') ||
      name.startsWith('get_workspace_') ||
      name === 'resume_config_versions'
    )
      reads.push(name)
  })

  await page.route(
    rpc + 'get_workspace_insights',
    (route) => route.fulfill({ status: 404, json: { code: 'PGRST202' } }),
    { times: 1 },
  )

  await page.goto('/workspace')

  const failures = page.getByRole('status').filter({ hasText: '加载失败' })

  for (const label of [
    '岗位',
    'ATS 检测',
    'ATS 分数趋势',
    '版本动态',
    '本周编辑次数',
  ])
    await expect(failures.filter({ hasText: label })).toBeVisible()

  expect(reads).toEqual(['get_workspace_insights'])

  const retry = page.waitForRequest(
    (request) =>
      request.method() === 'POST' &&
      request.url() === rpc + 'get_workspace_insights',
  )

  await failures
    .filter({ hasText: 'ATS 检测' })
    .getByRole('button', { name: '重试' })
    .click()

  await expect(
    page.getByRole('meter', { name: '平均 ATS 分' }),
  ).toHaveAttribute('aria-valuenow', '84')

  expect((await retry).postDataJSON().p_sections).toEqual(['ats'])
  await expect(failures).toHaveCount(4)
  expect(reads).toEqual(['get_workspace_insights', 'get_workspace_insights'])
})

test('仅有岗位时直接查看面试，ATS 失败不隐藏已到的数据', async ({ page }) => {
  const reads: string[] = []

  page.on('request', (req) => {
    if (
      req.url().startsWith(rpc) &&
      !req.url().endsWith('get_app_github_stars')
    )
      reads.push(req.url().slice(rpc.length))
  })

  await page.route(
    rpc + 'get_workspace_insights',
    (route) =>
      route.fulfill({
        json: {
          ...insights,
          ats: null,
          jobs: {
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
        },
      }),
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
  expect(reads).toEqual(['get_workspace_insights', 'get_workspace_insights'])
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

test('手机长名称只读摘要，切到桌面可重试失败的预览，图表与动态收齐', async ({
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

  await page.route(api + 'resume_config?*', (route) =>
    route.fulfill(
      ++requests === 1
        ? { status: 403, json: { message: '暂不可用' } }
        : { json: [{ ...card, self_evaluation: { content: '界面设计' } }] },
    ),
  )

  await page.route(rpc + 'get_workspace_insights', (route) =>
    route.fulfill({
      json: {
        ...insights,
        versions: [1, 2, 3, 4].map((version_no) => ({
          resume_id: id,
          version_no,
          created_at: now,
          source_type: 'manual',
          resume: { display_name: '前端工程师' },
        })),
      },
    }),
  )

  await page.evaluate(() => window.assistant.createLocal('项目经历'))
  await page.setViewportSize({ width: 320, height: 760 })
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
  await page.goto('/workspace')

  await expect(
    page.getByRole('heading', { name: card.display_name }),
  ).toBeVisible()

  await expect(page.locator('[data-resume-preview-state]')).toHaveCount(0)

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  )

  const edits = page.getByRole('button', { name: '继续编辑' })

  await expect(edits).toHaveCount(2)

  expect((await edits.first().boundingBox())!.x).toBeCloseTo(
    (await edits.last().boundingBox())!.x,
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

  expect(requests).toBe(0)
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

  const retry = page.getByRole('article').getByRole('button', { name: '重试' })

  await retry.scrollIntoViewIfNeeded()
  await expect(retry).toBeInViewport({ ratio: 1 })
  await retry.click()

  const ready = page.locator('[data-resume-preview-state=ready]')

  await expect(ready).toHaveCount(2, { timeout: 15000 })
  await page.getByRole('button', { name: '切换导航栏' }).click()
  await expect(ready).toHaveCount(2)
  expect(requests).toBe(2)
})
