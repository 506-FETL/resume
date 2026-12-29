import { expect, test, type Page } from '../../support/playwright/test'
import { openBoard } from './tracker-board-data'

const slot = '[data-motion-drag-slot]'

test('跨列只倾斜浮层内的卡片，空列保留无边框的等高落点', async ({
  page,
  baseURL,
}) => {
  const [job] = await openBoard(page, baseURL)
  const card = page.locator(`[data-motion-drag-item="${job.id}"]`)
  const preview = page.locator('[data-motion-drag-preview]')
  const target = page.locator('[data-motion-drop-container=assessment]')
  const gap = target.locator(slot)
  const from = (await card.boundingBox())!
  const to = (await target.boundingBox())!
  const grab = { x: 75, y: 42 }

  await page.mouse.move(from.x + grab.x, from.y + grab.y)
  await page.mouse.down()
  await page.mouse.move(to.x + 90, to.y + 180, { steps: 14 })
  await expect(gap).toBeVisible()
  await expect(preview).toContainText(job.position)
  await expect(preview).toContainText(job.company)

  await expect(
    preview.locator('img[src="/tracker-art/banner.svg"]'),
  ).toHaveCount(0)

  await expect(preview.locator('[data-slot=card]')).toHaveCSS('height', '88px')

  const angles = () =>
    preview.evaluate((layer) => {
      const angle = (element: Element) => {
        const transform = getComputedStyle(element).transform

        const matrix = new DOMMatrixReadOnly(
          transform === 'none' ? undefined : transform,
        )

        return Math.round((Math.atan2(matrix.b, matrix.a) * 180) / Math.PI)
      }

      return [angle(layer), angle(layer.firstElementChild!)]
    })

  await expect.poll(angles).toEqual([0, 10])

  const [x, y] = await preview.evaluate((layer) =>
    getComputedStyle(layer.firstElementChild!)
      .transformOrigin.split(' ')
      .map(parseFloat),
  )

  expect(Math.abs(x - grab.x)).toBeLessThanOrEqual(1)
  expect(Math.abs(y - grab.y)).toBeLessThanOrEqual(1)
  await expect(target).not.toHaveCSS('box-shadow', /inset/)
  await expect(gap).toHaveCSS('border-width', '0px')
  await expect(gap).toHaveText('')
  expect((await gap.boundingBox())!.height).toBeCloseTo(from.height, 0)

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect.poll(angles).toEqual([0, 0])
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(preview).toHaveCount(0)
  await expect(gap).toHaveCount(0)
  await expect(card).toHaveAttribute('data-motion-drag-container-id', 'saved')
  await expect(card).toHaveCSS('opacity', '1')
})

test('键盘跨列仍显示卡片与焦点环，取消时回焦', async ({ page, baseURL }) => {
  const [job] = await openBoard(page, baseURL)
  const card = page.locator(`[data-motion-drag-item="${job.id}"]`)

  const target = page
    .locator('[data-motion-drop-container=assessment]')
    .locator(slot)

  await card.focus()

  for (const key of ['Space', 'ArrowRight', 'ArrowRight'])
    await page.keyboard.press(key)

  await expect(target).toContainText(job.company)
  await expect(target).not.toHaveCSS('box-shadow', 'none')
  await page.keyboard.press('Escape')
  await expect(target).toHaveCount(0)
  await expect(card).toBeFocused()
})

test('看板背景与其他模块一致，公司图标位于第二行且悬停右移', async ({
  page,
  baseURL,
}) => {
  const future = new Date()

  future.setDate(future.getDate() + 3)

  const dateStr = [
    future.getFullYear(),
    String(future.getMonth() + 1).padStart(2, '0'),
    String(future.getDate()).padStart(2, '0'),
  ].join('-')

  const [job] = await openBoard(page, baseURL, (rows) => {
    rows[0].company = '示例公司'
    rows[0].position = '前端开发工程师'
    rows[0].location = '深圳'
    rows[0].salary = '25-40K'
    rows[0].next_action = '投递结果'
    rows[0].next_action_date = dateStr
  })

  const board = page.getByRole('region', { name: '职位看板' })
  const boardContainer = board.locator('..')

  const bodyBg = await page.evaluate(
    () => getComputedStyle(document.body).backgroundColor,
  )

  await expect(boardContainer).toHaveCSS('background-color', bodyBg)

  const card = page.locator(`[data-motion-drag-item="${job.id}"]`)
  const banner = card.locator('img[src="/tracker-art/banner.svg"]')
  const title = card.getByText('前端开发工程师')
  const icon = card.getByText('示', { exact: true })
  const company = card.getByText('示例公司', { exact: true })
  const location = card.getByText('深圳')
  const action = card.getByText('投递结果')
  const schedule = card.locator('time')
  const checkbox = card.getByRole('checkbox').locator('..')

  await expect(banner).toHaveCount(0)

  const cardBox = (await card.boundingBox())!
  const titleBefore = (await title.boundingBox())!
  const iconBefore = (await icon.boundingBox())!
  const companyBefore = (await company.boundingBox())!
  const locationBefore = (await location.boundingBox())!
  const actionBox = (await action.boundingBox())!
  const scheduleBox = (await schedule.boundingBox())!

  expect(cardBox.height).toBeCloseTo(128, 0)
  expect(titleBefore.y - cardBox.y).toBeCloseTo(16, 0)
  expect(titleBefore.y + titleBefore.height).toBeLessThan(companyBefore.y)
  expect(Math.abs(iconBefore.x - titleBefore.x)).toBeLessThanOrEqual(1)
  expect(iconBefore.x + iconBefore.width).toBeLessThan(companyBefore.x)
  expect(companyBefore.x + companyBefore.width).toBeLessThan(locationBefore.x)
  expect(Math.abs(iconBefore.y - companyBefore.y)).toBeLessThanOrEqual(3)
  expect(iconBefore.height).toBeCloseTo(20, 0)
  expect(Math.abs(locationBefore.y - companyBefore.y)).toBeLessThanOrEqual(4)
  expect(actionBox.y).toBeGreaterThan(companyBefore.y)
  expect(scheduleBox.x + scheduleBox.width).toBeLessThan(actionBox.x)
  await expect(schedule).toHaveAttribute('datetime', dateStr)

  await expect(checkbox).toHaveCSS('opacity', '0')
  await card.hover()
  await expect(checkbox).toHaveCSS('opacity', '1')

  await expect
    .poll(async () => Math.round((await icon.boundingBox())!.x - iconBefore.x))
    .toBe(24)

  const titleAfter = (await title.boundingBox())!
  const iconAfter = (await icon.boundingBox())!
  const companyAfter = (await company.boundingBox())!
  const locationAfter = (await location.boundingBox())!

  expect(Math.round(titleAfter.x - titleBefore.x)).toBe(24)
  expect(Math.abs(iconAfter.x - titleAfter.x)).toBeLessThanOrEqual(1)
  expect(Math.round(locationAfter.x - locationBefore.x)).toBe(24)
  expect(companyAfter.x + companyAfter.width).toBeLessThan(locationAfter.x)
  expect((await card.boundingBox())!.height).toBeCloseTo(cardBox.height, 0)

  await card.getByRole('button', { name: /查看 示例公司/ }).click()
  await page.mouse.move(0, 0)
  await expect(checkbox).toHaveCSS('opacity', '0')

  await expect
    .poll(async () => Math.round((await icon.boundingBox())!.x - iconBefore.x))
    .toBe(0)

  await expect(
    card.getByRole('button', { name: /查看 示例公司/ }),
  ).toHaveAttribute('aria-current', 'true')
})

test('从职位标题拖动可让位，取消后保留原卡片且不打开详情', async ({
  page,
  baseURL,
}) => {
  const [job] = await openBoard(page, baseURL)
  const card = page.locator(`[data-motion-drag-item="${job.id}"]`)
  const destination = page.locator('[data-motion-drop-container=assessment]')
  const title = card.getByRole('button', { name: /查看 云杉/ })

  await title.hover()
  await page.mouse.down()
  await destination.hover({ position: { x: 90, y: 90 } })
  await expect(destination.locator(slot)).toBeVisible()
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(page.locator(slot)).toHaveCount(0)
  await expect(card).toHaveAttribute('data-motion-drag-container-id', 'saved')
  await expect(title).not.toHaveAttribute('aria-current', 'true')
})

async function prepareBoardDetail(page: Page, baseURL?: string) {
  const [job] = await openBoard(page, baseURL)

  await page.route('https://p0.invalid/rest/v1/company?*', (route) =>
    route.fulfill({
      json: [
        {
          ...job,
          stage_details: [],
          activities: [],
          interview_sub_stages: [],
          job_submissions: [],
        },
      ],
    }),
  )
}

test('桌面看板给职位详情留出阅读空间，收窄后左侧仍能完整显示三列', async ({
  page,
  baseURL,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await prepareBoardDetail(page, baseURL)
  await page.setViewportSize({ width: 1440, height: 900 })

  const panel = page.getByRole('region', { name: '职位详情' })
  const board = page.getByRole('region', { name: '职位看板' })
  const columns = board.locator('[data-stage-column]')

  const gap = () =>
    columns.evaluateAll(
      ([a, b]) =>
        b.getBoundingClientRect().left - a.getBoundingClientRect().right,
    )

  const checkColumns = async (count: number) => {
    const last = (await columns.nth(count - 1).boundingBox())!
    const left = (await board.boundingBox())!

    expect(last.x + last.width).toBeCloseTo(left.x + left.width, 0)
  }

  const initialGap = await gap()

  await page.getByRole('button', { name: /查看 云杉/ }).click()
  await expect(panel.getByRole('tab', { name: '阶段详情' })).toBeVisible()

  const width = (await panel.boundingBox())!.width

  expect(width).toBeGreaterThanOrEqual(460)
  await panel.getByRole('button', { name: '展开详情' }).click()

  await expect
    .poll(async () => (await panel.boundingBox())!.width)
    .toBeGreaterThan(width)

  await panel.getByRole('button', { name: '收窄详情' }).click()

  await expect
    .poll(async () => (await panel.boundingBox())!.width)
    .toBeCloseTo(width, 0)

  const bounds = (await panel.boundingBox())!
  const body = (await panel.getByRole('tablist').first().boundingBox())!
  const left = (await board.boundingBox())!

  expect(body.x - bounds.x).toBeGreaterThanOrEqual(28)
  expect(body.width).toBeGreaterThanOrEqual(420)
  expect(bounds.x - left.x - left.width).toBeLessThanOrEqual(17)
  expect(await gap()).toBeLessThan(initialGap)
  await checkColumns(3)
  await page.setViewportSize({ width: 1680, height: 900 })
  await checkColumns(4)
  await page.setViewportSize({ width: 1260, height: 800 })

  const search = page.getByRole('searchbox', { name: '搜索职位' })
  const tools = page.getByRole('group', { name: '职位工具' })
  const field = (await search.boundingBox())!
  const actions = (await tools.boundingBox())!

  expect(actions.y + actions.height / 2).toBeCloseTo(
    field.y + field.height / 2,
    0,
  )

  const textWidth = await search.evaluate((input) => {
    const style = getComputedStyle(input)

    return (
      input.clientWidth -
      parseFloat(style.paddingLeft) -
      parseFloat(style.paddingRight)
    )
  })

  expect(textWidth).toBeGreaterThanOrEqual(98)
  await page.setViewportSize({ width: 1440, height: 900 })
  await panel.getByRole('button', { name: '关闭详情' }).click()
  await expect.poll(gap).toBeCloseTo(initialGap, 0)
})

test('看板详情下滑时滚动条与页签保持间距，操作栏固定，关闭后回焦原卡', async ({
  page,
  baseURL,
}) => {
  await prepareBoardDetail(page, baseURL)
  await page.setViewportSize({ width: 1260, height: 650 })

  const opener = page.getByRole('button', { name: /查看 云杉/ })
  const panel = page.getByRole('region', { name: '职位详情' })
  const row = panel.getByRole('heading', { name: '职位详情' }).locator('..')
  const content = panel.locator('[data-slot=detail-content]')

  await opener.press('Enter')
  await expect(panel.getByRole('button', { name: '放大编辑' })).toBeVisible()

  await content.evaluate((el) => {
    el.scrollTop = 42
  })

  await expect(content).toHaveJSProperty('scrollTop', 42)

  const bounds = (await panel.boundingBox())!
  const bar = (await row.boundingBox())!
  const body = (await content.boundingBox())!
  const tabs = (await panel.getByRole('tablist').first().boundingBox())!

  const scrollEdge = await content.evaluate((el) => {
    const rect = el.getBoundingClientRect()
    const x = rect.left + el.clientWidth
    const target = document.elementFromPoint(x - 1, rect.top + 12)

    return { x, visible: el.contains(target) }
  })

  expect(bar.y).toBeCloseTo(bounds.y, 0)
  expect(bar.x).toBeCloseTo(bounds.x, 0)
  expect(bar.width).toBeCloseTo(bounds.width, 0)
  expect(body.y).toBeCloseTo(bar.y + bar.height, 0)
  expect(scrollEdge.x - tabs.x - tabs.width).toBeGreaterThanOrEqual(16)
  expect(scrollEdge.visible).toBe(true)
  expect(body.x + body.width).toBeGreaterThan(bar.x + bar.width)

  await expect(row).toHaveCSS(
    'background-color',
    await panel.evaluate((el) => getComputedStyle(el).backgroundColor),
  )

  const menu = panel.getByRole('button', { name: '更多操作' })

  await menu.click()
  await expect(page.getByRole('menu')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(menu).toBeFocused()
  await expect(content).toHaveJSProperty('scrollTop', 42)
  await panel.getByRole('button', { name: '关闭详情' }).click()
  await expect(opener).toBeFocused()
})
