import { expect, test } from '../../support/playwright/test'
import { ownerId, signIn } from '../../support/playwright/auth'
import { setupNetwork } from '../../support/playwright/network'

test('同账户更新后批量刷新工作台，首轮统计晚到也不能覆盖它', async ({
  page,
  baseURL,
}) => {
  await signIn(page)
  await setupNetwork(page, baseURL)
  await page.routeWebSocket('**/*', () => {})

  let release!: () => void

  const first = new Promise<void>((resolve) => {
    release = resolve
  })

  const calls: string[][] = []
  const api = 'https://p0.invalid/rest/v1/'

  await page.route(api + 'dashboard_resume_cards?*', (r) =>
    r.fulfill({
      json: [],
      headers: {
        'content-range': '*/0',
        'access-control-expose-headers': 'content-range',
      },
    }),
  )

  await page.route(api + 'rpc/get_workspace_insights', async (r) => {
    const keys = r.request().postDataJSON().p_sections

    calls.push(keys)

    const initial = calls.length === 1

    if (initial) await first

    return r.fulfill({
      json: {
        ats: {
          assessed_count: 1,
          scored_count: 1,
          score_sum: initial ? 50 : 92,
          pending_count: 0,
        },
        trend: [],
        weeklyEdits: [0, 0, 0, 0, 0, 0, 0],
        versions: [],
      },
    })
  })

  const meter = page.getByRole('meter', { name: '平均 ATS 分' })

  try {
    await page.goto('/workspace')
    await expect.poll(() => calls.length).toBe(1)

    await page.evaluate(async (owner) => {
      const src = '/src/'

      const { notifyWorkspaceChanges } = await import(
        src + 'modules/workspace/adapters/changes.ts'
      )

      await notifyWorkspaceChanges('different')
      await notifyWorkspaceChanges(owner)
    }, ownerId)

    await expect(meter).toHaveAttribute('aria-valuenow', '92')
  } finally {
    release()
  }

  await expect(page.locator('[data-activity-cell]')).toHaveCount(35)
  await expect(meter).toHaveAttribute('aria-valuenow', '92')

  expect(calls).toEqual([
    ['jobs', 'ats', 'trend', 'versions', 'weeklyEdits'],
    ['jobs', 'ats', 'trend', 'versions', 'weeklyEdits'],
  ])
})
