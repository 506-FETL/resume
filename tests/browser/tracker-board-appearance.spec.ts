import { expect, test } from '@playwright/test'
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

test('公司图标位于第二行公司前且悬停右移，跟进事项位于右下角日期前', async ({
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
    rows[0].company = '腾讯'
    rows[0].position = '前端开发工程师'
    rows[0].location = '深圳'
    rows[0].salary = '25-40K'
    rows[0].next_action = '投递结果'
    rows[0].next_action_date = dateStr
  })

  const card = page.locator(`[data-motion-drag-item="${job.id}"]`)
  const title = card.getByText('前端开发工程师')
  const icon = card.getByText('腾', { exact: true })
  const company = card.getByText('腾讯', { exact: true })
  const salary = card.getByText('25-40K')
  const focus = card.getByRole('button', { name: '关注前端开发工程师' })
  const action = card.getByText('投递结果')
  const schedule = card.getByText('3 天后')
  const checkbox = card.getByRole('checkbox')

  const cardBox = (await card.boundingBox())!
  const titleBefore = (await title.boundingBox())!
  const iconBefore = (await icon.boundingBox())!
  const companyBefore = (await company.boundingBox())!
  const salaryBefore = (await salary.boundingBox())!
  const focusBefore = (await focus.boundingBox())!
  const actionBox = (await action.boundingBox())!
  const scheduleBox = (await schedule.boundingBox())!

  // 第二行图标位于公司名称前、与标题左对齐，高度匹配第二行字体
  expect(Math.abs(iconBefore.x - titleBefore.x)).toBeLessThanOrEqual(1)
  expect(iconBefore.x + iconBefore.width).toBeLessThan(companyBefore.x)
  expect(Math.abs(iconBefore.y - companyBefore.y)).toBeLessThanOrEqual(3)
  expect(iconBefore.height).toBeCloseTo(18, 0)

  // 跟进安排在右下角，事项在时间表前面
  expect(actionBox.y).toBeGreaterThan(companyBefore.y)
  expect(actionBox.x + actionBox.width).toBeLessThan(scheduleBox.x)

  expect(
    cardBox.x + cardBox.width - (scheduleBox.x + scheduleBox.width),
  ).toBeLessThanOrEqual(20)

  expect(actionBox.x).toBeGreaterThan(cardBox.x + cardBox.width / 3)

  // 悬停后复选框出现，标题与第二行公司同步右移，卡片高度不变且不遮挡右侧操作或薪资
  await expect(checkbox).toHaveCSS('opacity', '0')
  await card.hover()
  await expect(checkbox).toHaveCSS('opacity', '1')

  await expect
    .poll(async () => Math.round((await icon.boundingBox())!.x - iconBefore.x))
    .toBe(24)

  const cardAfter = (await card.boundingBox())!
  const titleAfter = (await title.boundingBox())!
  const iconAfter = (await icon.boundingBox())!
  const companyAfter = (await company.boundingBox())!
  const checkboxBox = (await checkbox.boundingBox())!

  expect(Math.round(titleAfter.x - titleBefore.x)).toBe(24)
  expect(Math.abs(iconAfter.x - titleAfter.x)).toBeLessThanOrEqual(1)
  expect(Math.abs(cardAfter.height - cardBox.height)).toBeLessThanOrEqual(0.5)
  expect(checkboxBox.x + checkboxBox.width).toBeLessThan(titleAfter.x)
  expect(titleAfter.x + titleAfter.width).toBeLessThanOrEqual(focusBefore.x)
  expect(companyAfter.x + companyAfter.width).toBeLessThan(salaryBefore.x)
})
