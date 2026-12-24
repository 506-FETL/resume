import { test, expect } from '../../support/playwright/test'
import { signIn } from '../../support/playwright/auth'
import { setupNetwork } from '../../support/playwright/network'
import { api, visit } from './tracker-workspace-data'

test.beforeEach(async ({ page, baseURL }) => {
  await setupNetwork(page, baseURL)
  await signIn(page)

  await page.route(api + 'get_app_github_stars', (r) =>
    r.fulfill({ json: null }),
  )
})

test('跟进按日期排列，翻页后可打开右侧详情并回到日程入口', async ({ page }) => {
  await visit(page)

  await page.getByRole('button', { name: '日程' }).click()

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

  await expect(page.getByRole('region', { name: '职位详情' })).toContainText(
    '山谷笔记',
  )

  await page.getByRole('button', { name: '关闭详情' }).click()
  await expect(page.getByRole('button', { name: '日程' })).toBeFocused()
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
  await page.getByRole('button', { name: /定位待跟进职位，2 个/ }).click()

  await page.getByRole('button', { name: '日程' }).click()

  const agenda = page.getByRole('region', { name: '跟进安排' })

  await expect(agenda.getByText('确认二面时间')).toBeVisible()
  await expect(agenda.getByText('询问进度')).toBeVisible()
  await agenda.getByRole('button', { name: '下一组跟进安排' }).click()
  await expect(agenda.getByText('整理作品集')).toBeVisible()

  await expect(page.locator('[data-stage-column=applied]')).toHaveAttribute(
    'aria-current',
    'true',
  )

  await expect(page.getByRole('button', { name: /查看 远山/ })).toHaveCount(1)
})

test('日程在视图切换和日程按钮之间展开，保留工具栏和正文位置', async ({
  page,
}) => {
  await visit(page, 1260)

  const trigger = page.getByRole('button', { name: '日程' })
  const tabs = page.getByRole('tab', { name: '切换到看板视图' })
  const agenda = page.getByRole('region', { name: '跟进安排' })

  const positions = () =>
    Promise.all(
      [
        tabs,
        trigger,
        page.getByRole('button', { name: '投递统计' }),
        page.getByRole('button', { name: '新增职位', exact: true }),
        page.getByRole('main', { name: '职位工作区' }),
      ].map((el) => el.boundingBox()),
    )

  await expect(trigger).toBeVisible()
  await expect(page.getByRole('region', { name: '职位看板' })).toBeVisible()

  const before = await positions()
  const [tab, button] = before

  if (!tab || !button) throw new Error('未找到页头按钮')

  await trigger.press('Enter')
  await expect(agenda).toBeVisible()
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')

  const calendar = agenda.locator('time')

  const [month, day] = await page.evaluate(() => {
    const now = new Date()

    return [now.getMonth() + 1, now.getDate()]
  })

  await expect(calendar).toBeVisible()

  await expect(calendar.locator('span:visible')).toHaveText([
    '',
    '',
    month + '月',
    String(day),
  ])

  const { top, bottom } = await calendar.evaluate((leaf) => {
    // 旋转后的装订环会伸出日历纸面，测量时一起计入。
    const boxes = [leaf, ...leaf.children].map((el) =>
      el.getBoundingClientRect(),
    )

    return {
      top: Math.min(...boxes.map((box) => box.top)),
      bottom: Math.max(...boxes.map((box) => box.bottom)),
    }
  })

  const center = button.y + button.height / 2

  await expect(agenda).toHaveCSS('height', '44px')
  expect(top).toBeGreaterThanOrEqual(center - 22)
  expect(bottom).toBeLessThanOrEqual(center + 22)
  expect(Math.abs((top + bottom) / 2 - center)).toBeLessThanOrEqual(2)

  await expect
    .poll(async () => {
      const rect = await agenda.boundingBox()

      return (
        rect &&
        rect.x >= tab.x + tab.width &&
        rect.x + rect.width <= button.x &&
        rect.y <= button.y + button.height / 2 &&
        rect.y + rect.height >= button.y + button.height / 2
      )
    })
    .toBe(true)

  expect(await positions()).toEqual(before)
  await page.keyboard.press('Tab')
  await page.keyboard.press('Escape')
  await expect(agenda).toBeHidden()
  await expect(trigger).toBeFocused()
  await trigger.click()
  await trigger.click()
  await expect(agenda).toBeHidden()
  expect(await positions()).toEqual(before)
})
