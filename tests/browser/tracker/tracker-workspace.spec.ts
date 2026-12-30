import { test, expect } from '../../support/playwright/test'
import { setupNetwork } from '../../support/playwright/network'
import { signIn } from '../../support/playwright/auth'
import { api, visit } from './tracker-workspace-data'

test.beforeEach(async ({ page, baseURL }) => {
  await setupNetwork(page, baseURL)
  await signIn(page)

  await page.route(api + 'get_app_github_stars', (r) =>
    r.fulfill({ json: null }),
  )
})

async function locate(page: import('@playwright/test').Page, stage: string) {
  await page.getByRole('button', { name: '定位阶段' }).click()
  await page.getByRole('menuitem', { name: new RegExp('^' + stage) }).click()
}

async function filter(
  page: import('@playwright/test').Page,
  stage: string,
  preview?: number,
) {
  await page.getByRole('button', { name: /^筛选职位/ }).click()

  const panel = page.getByRole('dialog', { name: '筛选职位' })

  await panel.getByRole('checkbox', { name: stage }).click()

  const apply = panel.getByRole('button', { name: /^查看/ })

  if (preview !== undefined)
    await expect(apply).toHaveText(`查看 ${preview} 个职位`)

  await apply.click()
}

test('看板按列翻动，拖到录用需确认，取消回焦，结束列可反向收起', async ({
  page,
}) => {
  await visit(page)

  const stage = (name: string) =>
    page.locator('[data-stage-column="' + name + '"]')

  await expect(stage('screen')).toBeInViewport({ ratio: 0.98 })
  await expect(stage('interview')).not.toBeInViewport()
  await page.getByRole('button', { name: '查看后面的阶段' }).click()
  await expect(stage('offer')).toBeInViewport({ ratio: 0.98 })

  const card = stage('interview').locator('[data-motion-drag-item]')

  const from = await card
    .getByRole('button', { name: /查看 山谷/ })
    .boundingBox()

  const to = await stage('offer').getByRole('list').boundingBox()

  if (!from || !to) throw new Error('未找到卡片或目标阶段')

  await page.mouse.move(from.x + 25, from.y + 10)
  await page.mouse.down()
  await page.mouse.move(to.x + 45, to.y + 32, { steps: 18 })
  await page.mouse.up()

  const dialog = page.getByRole('alertdialog')

  await expect(dialog).toContainText('已录用')
  await expect(dialog.getByRole('button', { name: '取消' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(card).toBeFocused()

  const expand = page.getByRole('button', { name: /展开已结束/ })

  await expand.click()
  await expect(stage('rejected')).toBeInViewport({ ratio: 0.98 })

  const close = page.getByRole('button', { name: '收起已结束' })

  await expect(close).toBeFocused()
  await close.press('Enter')
  await expect(expand).toBeFocused()
})

test('单条面试职位直接可见，无安排保留日历，列表分组和批量可退出', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await visit(page, 1190, 'single')

  await expect(
    page.getByRole('button', { name: /查看 山谷笔记/ }),
  ).toBeInViewport()

  await page.getByRole('button', { name: '日程' }).click()

  await expect(page.getByRole('region', { name: '跟进安排' })).toContainText(
    '暂无跟进安排',
  )

  await page.keyboard.press('Escape')
  await page.getByLabel('切换到列表视图').click()

  const sort = page.getByRole('button', { name: /排序与分组/ })

  await sort.click()

  const group = page.getByRole('menuitemcheckbox', { name: '按公司分组' })

  await group.click()
  await expect(sort).toHaveAccessibleName(/按公司分组/)
  await expect(page.getByText(/1 个进行中/)).toBeVisible()
  await sort.click()
  await group.click()
  await page.getByRole('button', { name: '批量管理' }).click()

  const select = page.getByRole('checkbox', { name: /选择 山谷笔记/ })

  await select.click()
  await expect(select).toBeChecked()

  await page
    .getByRole('button', { name: '退出批量管理', exact: true })
    .first()
    .click()

  await expect(select).toHaveCount(0)
})

test('窄屏沿用列表，日程每次显示一项，恢复桌面后仍为看板', async ({ page }) => {
  await visit(page, 320)

  const agenda = page.getByRole('region', { name: '跟进安排' })

  await expect(agenda.getByText('询问进度')).toBeVisible()
  await expect(agenda.getByText('确认二面时间')).toHaveCount(0)
  await agenda.getByRole('button', { name: '下一组跟进安排' }).click()
  await expect(agenda.getByText('确认二面时间')).toBeVisible()
  await expect(page.getByLabel('切换到看板视图')).toHaveCount(0)

  for (const width of [320, 390, 767]) {
    await page.setViewportSize({ width, height: 844 })

    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width)
  }

  await page.getByRole('tab', { name: /待跟进/ }).click()
  await expect(page.getByText('远山', { exact: true })).toHaveCount(0)
  await page.setViewportSize({ width: 1440, height: 920 })

  const board = page.getByRole('region', { name: '职位看板' })

  await expect(board.getByText('远山')).toBeVisible()

  await expect(board.locator('[data-stage-column=applied]')).toHaveAttribute(
    'aria-current',
    'true',
  )
})

for (const width of [390, 1440]) {
  test(`待跟进中筛选已保存，预览和列表均为零，切到全部才显示一个职位 · ${width}`, async ({
    page,
  }) => {
    await visit(page, width)

    if (width === 1440) await page.getByLabel('切换到列表视图').click()

    const pending = page.getByRole('tab', { name: /待跟进/ })
    const results = page.getByRole('tabpanel')

    await pending.click()
    await expect(results.getByText('山谷笔记')).toBeVisible()
    await filter(page, '已保存', 0)
    await expect(pending).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByText('当前显示 0 个职位')).toHaveCount(1)
    await expect(results.getByText('没有找到匹配的职位')).toBeVisible()

    await page.getByRole('tab', { name: /^全部/ }).click()
    await expect(page.getByText('当前显示 1 个职位')).toHaveCount(1)
    await expect(results.getByText('云杉')).toBeVisible()
  })
}

test('仅剩录用与结束职位时，日程显示空态，空阶段仍可定位', async ({ page }) => {
  await visit(page, 1640, 'finished')

  await page.getByRole('button', { name: '日程' }).click()

  const agenda = page.getByRole('region', { name: '跟进安排' })
  const board = page.getByRole('region', { name: '职位看板' })

  await expect(agenda).toContainText('暂无跟进安排')
  await expect(agenda.getByRole('button')).toHaveCount(0)

  await page.keyboard.press('Escape')

  const select = async (label: string, status: string) => {
    await locate(page, label)

    const column = board.locator('[data-stage-column="' + status + '"]')

    await expect(board.getByText('远山')).toHaveCount(1)

    await expect(
      page.getByRole('button', { name: '展开已结束，2 个职位' }),
    ).toBeVisible()

    await expect(column).toHaveAttribute('aria-current', 'true')
    await expect(column).toBeInViewport({ ratio: 0.98 })

    await expect(
      board.locator('[aria-current=true][data-stage-column]'),
    ).toHaveCount(1)
  }

  await select('已投递', 'applied')
  await select('面试中', 'interview')
  await select('已录用', 'offer')

  await expect(
    page.getByRole('button', { name: /定位待跟进职位，0/ }),
  ).toBeDisabled()

  await expect(board).toBeVisible()
  await filter(page, '笔试中')
  await expect(board.locator('[data-stage-column="written"]')).toBeVisible()
  await expect(board.getByText('远山')).toHaveCount(0)
  await page.getByLabel('切换到列表视图').click()
  await expect(page.getByText('没有找到匹配的职位')).toBeVisible()
})

test('已结束收起后，已录用完整停在看板右侧', async ({ page }) => {
  await visit(page, 1640, 'finished')

  const board = page.getByRole('region', { name: '职位看板' })
  const offer = board.locator('[data-stage-column=offer]')
  const open = page.getByRole('button', { name: /展开已结束/ })
  const close = page.getByRole('button', { name: '收起已结束' })

  for (const width of [1640, 1376, 1300, 1092, 810]) {
    await page.setViewportSize({ width, height: 850 })
    await open.click()

    await expect(board.locator('[data-stage-column=rejected]')).toBeInViewport({
      ratio: 0.98,
    })

    await close.click()
    await expect(open).toBeFocused()

    await expect
      .poll(() =>
        offer.evaluate((el) => {
          const viewport = el.closest('[role=region]')!

          return Math.abs(
            el.getBoundingClientRect().right -
              viewport.getBoundingClientRect().right,
          )
        }),
      )
      .toBeLessThan(1.5)

    await expect(offer).toBeInViewport({ ratio: 0.98 })

    await expect(
      page.getByRole('button', { name: '查看后面的阶段' }),
    ).toBeDisabled()
  }
})

test('看板快捷定位保留卡片和选择，列表仍按条件筛选', async ({ page }) => {
  await visit(page)

  const board = page.getByRole('region', { name: '职位看板' })
  const offer = board.locator('[data-stage-column=offer]')

  await expect(board.getByText('小满工作室')).toBeVisible()

  const queries: string[] = []

  page.on('request', (r) => {
    if (r.url().startsWith(api + 'get_tracker_job_')) queries.push(r.url())
  })

  await page.getByRole('button', { name: '批量管理' }).click()

  const check = page.getByRole('checkbox', { name: /选择 小满工作室/ })

  await check.click()
  await locate(page, '已录用')
  await expect(offer).toBeInViewport({ ratio: 0.98 })
  await expect(check).toBeChecked()
  await page.getByRole('button', { name: '查看前面的阶段' }).click()
  await expect(offer).not.toBeInViewport()
  await locate(page, '已录用')
  await expect(offer).toBeInViewport({ ratio: 0.98 })
  await expect(board.getByText('山谷笔记')).toHaveCount(1)
  await page.getByRole('button', { name: /^全部职位/ }).click()
  await page.getByRole('menuitem', { name: '全部职位' }).click()
  await expect(board.locator('[aria-current=true]')).toHaveCount(0)
  expect(queries).toEqual([])

  await page
    .getByRole('button', { name: '退出批量管理', exact: true })
    .first()
    .click()

  await page.getByLabel('切换到列表视图').click()
  await filter(page, '面试中')

  const list = page.getByRole('table', { name: '职位列表' })

  await expect(list.getByText('山谷笔记')).toBeVisible()
  await expect(list.getByText('小满工作室')).toHaveCount(0)
  await page.getByLabel('切换到看板视图').click()
  await expect(board.getByText('山谷笔记')).toBeVisible()
  await expect(board.getByText('小满工作室')).toHaveCount(0)
  await filter(page, '面试中')
  await expect(board.getByText('小满工作室')).toBeVisible()
})

test('列表查看职位详情后切换看板，详情关闭并直接定位到该职位所在列', async ({
  page,
}) => {
  await visit(page)

  const boardTab = page.getByLabel('切换到看板视图')
  const listTab = page.getByLabel('切换到列表视图')
  const detail = page.getByRole('region', { name: '职位详情' })
  const board = page.getByRole('region', { name: '职位看板' })

  await listTab.click()
  await expect(detail).toBeVisible()
  await page.getByRole('button', { name: /查看 山谷笔记/ }).click()
  await expect(detail).toContainText('山谷笔记')

  await boardTab.click()
  await expect(detail).toHaveCount(0)
  await expect(boardTab).toBeFocused()

  const interview = board.locator('[data-stage-column=interview]')

  await expect(interview).not.toHaveAttribute('aria-current', 'true')
  await expect(interview).toHaveCSS('box-shadow', 'none')
  await expect(interview).toBeInViewport({ ratio: 0.98 })
  await expect(interview.getByText('山谷笔记')).toBeInViewport()

  await listTab.click()
  await expect(detail).toBeVisible()
  await page.getByRole('button', { name: /查看 南风/ }).click()
  await expect(detail).toContainText('南风')

  await boardTab.click()
  await expect(detail).toHaveCount(0)

  const rejected = board.locator('[data-stage-column=rejected]')

  await expect(rejected).not.toHaveAttribute('aria-current', 'true')
  await expect(rejected).toHaveCSS('box-shadow', 'none')
  await expect(rejected).toBeInViewport({ ratio: 0.98 })
  await expect(rejected.getByText('南风')).toBeInViewport()
})
