import { expect, test, type Page } from '../../support/playwright/test'
import {
  createExample,
  expectLocalSave,
} from '../../support/playwright/editor-example'

async function projects(page: Page, baseURL?: string) {
  await createExample(page, baseURL)
  await page.getByRole('combobox', { name: '切换栏目' }).click()
  await page.getByRole('option', { name: '项目经验' }).click()

  const input = page.getByRole('textbox', { name: '项目名称' })
  const add = page.getByRole('button', { name: '添加项目经验' })
  const group = page.getByRole('group', { name: '切换项目经验' })
  const items = group.getByRole('button')

  await input.fill('平台')
  await add.click()
  await input.fill('设计系统')
  await add.click()
  await input.fill('看板')

  await expect(items).toHaveText(['平台', '设计系统', '看板'])

  return { input, add, items, group }
}

test('拖动未选中的标签，键盘调整当前项，刷新后保留顺序', async ({
  page,
  baseURL,
}) => {
  const { input, items } = await projects(page, baseURL)
  const first = items.first()
  const last = items.last()
  const box = (await last.boundingBox())!

  await first.hover()
  await page.mouse.down()

  const origin = (await first.boundingBox())!

  for (let i = 1; i <= 18; i++) {
    await page.mouse.move(
      origin.x + 12 + ((box.x + box.width - 16 - origin.x) * i) / 18,
      box.y + box.height / 2,
    )

    await page.waitForTimeout(18)
  }

  await expect(page.locator('[data-reordering=true]')).toBeVisible()
  await page.mouse.up()
  await expect(page.locator('[data-reordering=true]')).toHaveCount(0)
  await expect(items).toHaveText(['设计系统', '看板', '平台'])
  await expect(input).toHaveValue('看板')
  await items.nth(1).press('Alt+ArrowLeft')
  await expect(items).toHaveText(['看板', '设计系统', '平台'])
  await expect(items.first()).toBeFocused()
  await expect(page.locator('[data-resume-page]').first()).toContainText('看板')
  await expectLocalSave(page)
  await page.reload()
  await page.getByRole('button', { name: '编辑简历', exact: true }).click()
  await page.getByRole('combobox', { name: '切换栏目' }).click()
  await page.getByRole('option', { name: '项目经验' }).click()
  await expect(items).toHaveText(['看板', '设计系统', '平台'])
})

test('多选取消、重名部分删除、全删和重新添加', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 320, height: 720 })

  const { input, items, add } = await projects(page, baseURL)

  await input.fill('平台')

  const select = page.getByRole('button', { name: '多选', exact: true })
  const dialog = page.getByRole('alertdialog')
  const boxes = dialog.getByRole('checkbox')
  const confirm = dialog.getByRole('button', { name: /确认删除/ })

  await select.click()
  await expect(confirm).toBeDisabled()
  await boxes.nth(3).click()
  await dialog.getByRole('button', { name: '取消' }).click()
  await expect(select).toBeFocused()
  await select.click()
  await expect(confirm).toBeDisabled()
  await boxes.nth(1).click()
  await boxes.nth(2).click()
  await expect(confirm).toContainText('2')
  await confirm.click()
  await expect(items).toHaveCount(0)
  await expect(input).toHaveValue('平台')
  await expect(add).toBeFocused()
  await add.click()
  await input.fill('新项目')
  await select.click()
  await boxes.first().click()
  await expect(confirm).toContainText('2')
  await confirm.click()
  await expect(page.getByText('暂无项目经验')).toBeVisible()
  await expect(add).toBeFocused()
  await add.click()
  await expect(input).toHaveValue('')
  await expect(input).toBeFocused()
})

test('跨页经历只在第一段显示铅笔，缩回单页仍然显示', async ({
  page,
  baseURL,
}) => {
  await createExample(page, baseURL)

  const paper = page.locator('[data-resume-page]')

  await paper
    .first()
    .locator('[data-section=project_experience]')
    .getByText('校园活动报名系统')
    .first()
    .click()

  const rich = page.locator('[contenteditable=true]').first()

  await rich.fill(
    '这是跨页测试的一段项目说明，交付了项目文档和测试记录。'.repeat(185),
  )

  const marks = page.locator('[data-paper-focus]')

  await expect.poll(() => paper.count(), { timeout: 12000 }).toBeGreaterThan(1)
  await expect.poll(() => marks.count()).toBeGreaterThan(1)
  await expect(marks.locator('svg')).toHaveCount(1)
  await expect(marks.first().locator('svg')).toBeVisible()
  await rich.fill('项目交付')
  await expect(paper).toHaveCount(1)
  await expect(marks).toHaveCount(1)
  await expect(marks.locator('svg')).toHaveCount(1)
})

test.describe('触屏经历标签', () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
  })

  test('长按后拖动，轻点仍可切换', async ({ page, baseURL, browserName }) => {
    test.skip(browserName !== 'chromium', '使用 Chromium 触摸事件')

    const { items, input } = await projects(page, baseURL)
    const first = (await items.first().boundingBox())!
    const last = (await items.last().boundingBox())!
    const session = await page.context().newCDPSession(page)
    const touch = (x: number) => [{ x, y: first.y + first.height / 2 }]

    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: touch(first.x + first.width - 10),
    })

    await expect(items.first()).toHaveAttribute('data-held', '')

    const start = first.x + first.width - 10

    for (let i = 1; i <= 20; i++) {
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: touch(
          start + ((last.x + last.width - 6 - start) * i) / 20,
        ),
      })

      await page.waitForTimeout(18)
    }

    await expect(items).toHaveText(['设计系统', '看板', '平台'])

    await session.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    })

    await session.detach()

    await expect(items).toHaveText(['设计系统', '看板', '平台'])
    await expect(input).toHaveValue('看板')
    await items.first().tap()
    await expect(input).toHaveValue('设计系统')
  })
})

test('拖动期间按 Escape 放弃换位', async ({ page, baseURL }) => {
  const { items, input } = await projects(page, baseURL)

  await items.first().hover()

  const last = (await items.last().boundingBox())!

  await page.mouse.down()

  await page.mouse.move(last.x + last.width - 5, last.y + last.height / 2, {
    steps: 24,
  })

  await expect(page.locator('[data-reordering=true]')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(page.locator('[data-reordering=true]')).toHaveCount(0)
  await expect(items).toHaveText(['平台', '设计系统', '看板'])
  await expect(input).toHaveValue('看板')
})
