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
