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

test('跟进按日期排列，翻页后可打开详情并回到原来的事项', async ({ page }) => {
  await visit(page)

  const agenda = page.getByRole('region', { name: '跟进安排' })
  const tasks = agenda.getByRole('button').filter({ hasText: /今天|逾期|月/ })

  await expect(tasks).toHaveText([
    /逾期.*询问进度/,
    /今天.*确认二面时间/,
    /整理作品集/,
  ])

  await agenda.getByRole('button', { name: '下一组跟进安排' }).click()
  await expect(agenda.getByText('按时提交在线测评')).toBeVisible()
  await expect(agenda).not.toContainText('不再提醒')
  await agenda.getByRole('button', { name: '上一组跟进安排' }).click()

  const item = agenda.getByRole('button', { name: /确认二面时间/ })

  await item.focus()
  await item.press('Enter')
  await expect(page.getByRole('dialog')).toContainText('山谷笔记')
  await page.keyboard.press('Escape')
  await expect(item).toBeFocused()
})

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

  await expect(page.getByRole('region', { name: '跟进安排' })).toContainText(
    '暂无跟进安排',
  )

  await page.getByLabel('切换到列表视图').click()

  const group = page.getByRole('button', { name: '按公司分组' })

  await group.click()
  await expect(group).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText(/1 个进行中/)).toBeVisible()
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

test('统计重试后可定位待跟进，保留其他日程和职位', async ({ page }) => {
  let unavailable = true

  await visit(page, 1440, 'mixed', () => unavailable)

  const retry = page.getByRole('button', { name: '重试统计' })

  await expect(retry).toBeVisible()

  await expect(
    page.getByRole('button', { name: /查看 小满工作室/ }),
  ).toBeInViewport()

  unavailable = false
  await retry.click()
  await expect(retry).toHaveCount(0)
  await page.getByRole('button', { name: /待跟进：2 个职位/ }).click()

  const agenda = page.getByRole('region', { name: '跟进安排' })

  await expect(agenda.getByText('确认二面时间')).toBeVisible()
  await expect(agenda.getByText('询问进度')).toBeVisible()
  await expect(agenda.getByText('整理作品集')).toBeVisible()

  await expect(page.locator('[data-stage-column=applied]')).toHaveAttribute(
    'aria-current',
    'true',
  )

  await expect(page.getByRole('button', { name: /查看 远山/ })).toHaveCount(1)
})

test('仅剩录用与结束职位时，日程显示空态，空阶段仍可定位', async ({ page }) => {
  await visit(page, 1640, 'finished')

  const agenda = page.getByRole('region', { name: '跟进安排' })
  const board = page.getByRole('region', { name: '职位看板' })

  await expect(agenda).toContainText('暂无跟进安排')
  await expect(agenda.getByRole('button')).toHaveCount(0)

  const select = async (label: string, status: string) => {
    await page
      .getByRole('button', { name: new RegExp('^' + label + '：') })
      .click()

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
  await page.getByRole('button', { name: /待跟进：0 个职位/ }).click()
  await expect(agenda).toContainText('暂无待跟进的职位')
  await expect(board).toBeVisible()
  await page.getByRole('button', { name: '全部阶段' }).click()
  await page.getByRole('menuitemradio', { name: /笔试中/ }).click()

  await expect(board.locator('[data-stage-column="written"]')).toHaveAttribute(
    'aria-current',
    'true',
  )

  await page.getByRole('button', { name: /已录用：1 个职位/ }).click()

  await expect(board.locator('[data-stage-column=offer]')).toHaveAttribute(
    'aria-current',
    'true',
  )

  await expect(
    page.getByRole('button', { name: '笔试中', exact: true }),
  ).toBeVisible()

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
  const interview = page.getByRole('button', { name: /面试中：1 个职位/ })
  const locate = page.getByRole('button', { name: /已录用：1 个职位/ })

  await expect(board.getByText('小满工作室')).toBeVisible()

  const queries: string[] = []

  page.on('request', (r) => {
    if (r.url().startsWith(api + 'get_tracker_job_')) queries.push(r.url())
  })

  await page.getByRole('button', { name: '批量管理' }).click()

  const check = page.getByRole('checkbox', { name: /选择 小满工作室/ })

  await check.click()
  await locate.click()
  await expect(offer).toBeInViewport({ ratio: 0.98 })
  await expect(check).toBeChecked()
  await page.getByRole('button', { name: '查看前面的阶段' }).click()
  await expect(offer).not.toBeInViewport()
  await locate.click()
  await expect(offer).toBeInViewport({ ratio: 0.98 })
  await expect(board.getByText('山谷笔记')).toHaveCount(1)
  await page.getByRole('button', { name: /全部职位：/ }).click()
  await expect(board.locator('[aria-current=true]')).toHaveCount(0)
  expect(queries).toEqual([])

  await page
    .getByRole('button', { name: '退出批量管理', exact: true })
    .first()
    .click()

  await page.getByLabel('切换到列表视图').click()
  await interview.click()
  await expect(page.getByText('山谷笔记', { exact: true }).last()).toBeVisible()
  await expect(page.getByText('小满工作室', { exact: true })).toHaveCount(0)
  await page.getByLabel('切换到看板视图').click()
  await expect(board.getByText('小满工作室')).toHaveCount(1)

  await expect(board.locator('[data-stage-column=interview]')).toHaveAttribute(
    'aria-current',
    'true',
  )
})
