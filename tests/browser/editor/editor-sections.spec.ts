import { expect, type Locator, test } from '../../support/playwright/test'
import {
  createExample,
  expectLocalSave,
} from '../../support/playwright/editor-example'

test('纸面定位与逐条编辑，至今只跟随选中的项目', async ({ page, baseURL }) => {
  await createExample(page, baseURL)

  const paper = page.locator('[data-resume-page]').first()

  const project = paper.getByText('校园活动报名系统').first()

  await expect(project).toHaveCSS('cursor', 'pointer')
  await project.click()

  const title = page.getByRole('textbox', { name: '项目名称' })

  await expect(title).toBeFocused()

  const end = page.getByRole('button', { name: /结束时间/ })
  const date = await end.textContent()

  await page.getByRole('button', { name: '添加项目经验' }).click()
  await expect(title).toBeFocused()
  await title.fill('图书预约助手')

  const current = page.getByRole('checkbox', { name: '至今' })

  await current.click()
  await expect(end).toBeDisabled()
  await expect(page.getByText('本栏顺序', { exact: false })).toHaveCount(0)

  await expect(
    page.getByRole('button', { name: /[上下]移项目经验/ }),
  ).toHaveCount(0)

  await page
    .getByRole('button', { name: /图书预约助手/ })
    .press('Alt+ArrowLeft')

  await expect(title).toHaveValue('图书预约助手')
  await page.getByRole('button', { name: /校园活动报名系统/ }).click()
  await expect(current).not.toBeChecked()
  await expect(end).toHaveText(date!)
  await page.getByRole('button', { name: /图书预约助手/ }).click()
  await expect(current).toBeChecked()

  await page
    .getByText('至今', { exact: true })
    .filter({ visible: true })
    .last()
    .click()

  await expect(end).toBeEnabled()

  await current.click()
  await expectLocalSave(page)
  await page.reload()

  await paper.getByText('图书预约助手').first().click()
  await expect(title).toHaveValue('图书预约助手')
  await expect(current).toBeChecked()
  await paper.getByText('校园活动报名系统').first().click()
  await expect(current).not.toBeChecked()
  await expect(end).toHaveText(date!)
})

test('窄屏点击纸面描述能直接输入，富文本格式和图片始终可用', async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 320, height: 730 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await createExample(page, baseURL)

  const button = (name: string) =>
    page.getByRole('button', { name, exact: true })

  await button('预览').click()

  await page
    .locator('[data-resume-page]')
    .getByText(/在课程项目中负责/)
    .first()
    .click()

  const editor = page.locator('[contenteditable=true]').first()

  await expect(editor).toBeFocused()

  const bar = page.getByRole('toolbar', { name: '文字格式' })

  await button('加粗').click()
  await expect(editor).toBeFocused()
  await page.keyboard.insertText('新增项目说明')
  await expect(editor.locator('strong')).toContainText('新增项目说明')
  await button('链接').click()
  await button('返回格式工具栏').click()
  await expect(button('两端对齐')).toBeVisible()
  await checkImageButton(bar)
})

async function checkImageButton(bar: Locator) {
  const image = bar.getByRole('button', { name: '插入图片' })

  await expect(image).toBeEnabled()
  await expect(image).toHaveText('插入图片')
  await image.scrollIntoViewIfNeeded()

  const label = await image.locator('.tiptap-button-text').boundingBox()
  const icon = await image.locator('svg').first().boundingBox()
  const row = await bar.boundingBox()

  expect(label!.x).toBeGreaterThanOrEqual(icon!.x + icon!.width)
  expect(label!.y).toBeGreaterThanOrEqual(row!.y)
  expect(label!.y + label!.height).toBeLessThanOrEqual(row!.y + row!.height)
  expect(label!.x + label!.width).toBeLessThanOrEqual(row!.x + row!.width)
  await image.click()

  await expect(
    bar.page().locator('.simple-editor-wrapper input[type=file]'),
  ).toHaveCount(1)

  await expect(bar.page().getByText('上传图片', { exact: true })).toBeVisible()
  await expect(bar.page().getByText(/或拖放图片文件到此处/)).toHaveCount(0)
}

test('桌面窄侧栏保留完整工具栏，插入图片文字和图标同排', async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await createExample(page, baseURL)
  await page.getByRole('combobox', { name: '切换栏目' }).click()
  await page.getByRole('option', { name: '教育背景' }).click()
  await page.locator('[contenteditable=true]').first().click()

  const bar = page.getByRole('toolbar', { name: '文字格式' })

  await expect(bar.getByText('存入职业档案')).toBeVisible()
  await expect(bar.getByRole('button', { name: '两端对齐' })).toBeVisible()
  await checkImageButton(bar)
})

for (const touch of [false, true]) {
  test(
    '管理栏目跨三行拖动后刷新仍保持顺序 · ' + (touch ? '触摸' : '鼠标'),
    async ({ page, baseURL, browserName }) => {
      test.skip(
        touch && browserName !== 'chromium',
        '多点触摸事件使用 Chromium 设备模拟',
      )

      await page.setViewportSize({ width: touch ? 390 : 1280, height: 840 })
      await createExample(page, baseURL)

      const button = (name: string) =>
        page.getByRole('button', { name, exact: true })

      const rows = page.locator('[data-sort-id]')
      const source = button('拖动 求职意向')

      await expect(page.getByRole('tab', { name: '排版' })).toHaveCSS(
        'cursor',
        'pointer',
      )

      await expect(button('管理栏目')).toHaveCSS('cursor', 'pointer')
      await button('管理栏目').click()
      await expect(source).toHaveCSS('cursor', 'pointer')
      await source.click({ trial: true })

      const first = (await source.boundingBox())!
      const last = (await button('拖动 项目经验').boundingBox())!
      const x = first.x + first.width / 2
      const y = first.y + first.height / 2
      const cdp = touch ? await page.context().newCDPSession(page) : null

      if (cdp) {
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ x, y }],
        })
      } else {
        await page.mouse.move(x, y)
        await page.mouse.down()
      }

      // 每一帧移动一小段，覆盖首次换位之后手势丢失的回归。
      for (let i = 1; i <= 16; i++) {
        const moveY = y + ((last.y - first.y) * i) / 16

        if (cdp) {
          await cdp.send('Input.dispatchTouchEvent', {
            type: 'touchMove',
            touchPoints: [{ x, y: moveY }],
          })
        } else {
          await page.mouse.move(x, moveY)
        }

        await page.evaluate(
          () =>
            new Promise<void>((resolve) =>
              requestAnimationFrame(() => resolve()),
            ),
        )
      }

      if (cdp) {
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchEnd',
          touchPoints: [],
        })

        await cdp.detach()
      } else await page.mouse.up()

      await expect(rows.nth(3)).toHaveAttribute('data-sort-id', 'job_intent')
      await button('确认').click()

      await expectLocalSave(page)

      await page.reload()
      await button('编辑简历').click({ timeout: 15000 })
      await button('管理栏目').click()
      await expect(rows.nth(3)).toHaveAttribute('data-sort-id', 'job_intent')

      await expect(rows.first()).toHaveAttribute(
        'data-sort-id',
        'edu_background',
      )
    },
  )
}

test('项目增到十条后切换到第五条，不改动第一条的值', async ({
  page,
  baseURL,
}) => {
  await createExample(page, baseURL)

  const paper = page.locator('[data-resume-page]').first()
  const name = page.getByRole('textbox', { name: '项目名称' })
  const picker = page.getByRole('group', { name: '切换项目经验' })

  await paper.getByText('校园活动报名系统').first().click()

  const original = await name.inputValue()

  for (let index = 2; index <= 10; index++) {
    await page.getByRole('button', { name: '添加项目经验' }).click()
    await expect(name).toBeFocused()
    await expect(name).toHaveValue('')
    await name.fill('项目' + index)
  }

  const last = picker.getByRole('button', { name: '项目10' })

  await expect(last).toHaveAttribute('aria-pressed', 'true')
  await expect(last).toBeInViewport({ ratio: 0.99 })
  await expect(picker.getByRole('button')).toHaveCount(10)

  const previous = page.getByRole('button', { name: '向前滚动项目经验' })

  await previous.click()
  await expect(last).not.toBeInViewport()
  await expect(name).toHaveValue('项目10')
  await paper.getByText('项目10', { exact: true }).first().click()
  await expect(name).toBeFocused()
  await expect(last).toBeInViewport({ ratio: 0.99 })
  await previous.click()
  await expect(picker.getByRole('button', { name: '项目5' })).toBeInViewport()
  await picker.getByRole('button', { name: '项目5' }).click()
  await expect(name).toHaveValue('项目5')
  await name.fill('预约系统')
  await expectLocalSave(page)
  await page.reload()
  await paper.getByText('预约系统', { exact: true }).first().click()
  await expect(name).toHaveValue('预约系统')

  const active = picker.getByRole('button', { name: '预约系统' })

  await expect(active).toHaveAttribute('aria-pressed', 'true')
  await expect(active).toBeInViewport({ ratio: 0.99 })
  await active.press('Home')
  await expect(picker.getByRole('button', { name: original })).toBeFocused()

  await expect(name).toHaveValue(original)
})

test('手机同名和长项目保留直接切换，增删排序后选中条目可见', async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 320, height: 730 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await createExample(page, baseURL)
  await page.getByRole('combobox', { name: '切换栏目' }).click()
  await page.getByRole('option', { name: '项目经验' }).click()

  const add = page.getByRole('button', { name: '添加项目经验' })
  const name = page.getByRole('textbox', { name: '项目名称' })
  const picker = page.getByRole('group', { name: '切换项目经验' })
  const items = picker.getByRole('button')

  await add.click()
  await add.click()
  await expect(items).toHaveCount(3)
  await expect(items.nth(1)).toContainText('2')
  await expect(items.nth(2)).toContainText('3')

  const long = '面向大型跨部门团队的一站式人才管理与招聘系统'

  await name.fill(long)
  await add.click()
  await name.fill(long)
  await expect(items).toHaveCount(4)
  await expect(items.last()).toBeInViewport({ ratio: 0.99 })
  await expect(name).toBeFocused()
  await items.last().press('ArrowLeft')
  await expect(items.nth(2)).toBeFocused()
  await expect(items.nth(2)).toHaveAttribute('aria-pressed', 'true')
  await name.fill('项目三')
  await items.nth(2).press('Alt+ArrowRight')
  await expect(items.last()).toHaveText('项目三')
  await expect(items.last()).toBeInViewport({ ratio: 0.99 })
  await page.getByRole('button', { name: /删除项目经验/ }).click()

  await expect(page.getByRole('alertdialog')).toHaveAccessibleName(
    '删除「项目三」？',
  )

  await page.getByRole('button', { name: '删除', exact: true }).click()
  await expect(items).toHaveCount(3)
  await expect(name).toHaveValue(long)
  await expect(items.last()).toBeInViewport({ ratio: 0.99 })
  await items.last().press('Home')
  await expect(items.first()).toBeInViewport({ ratio: 0.99 })
  await items.first().press('End')
  await expect(items.last()).toBeInViewport({ ratio: 0.99 })
})

test('纸面定位包围所选条目，随缩放更新，不进入打印或排版', async ({
  page,
  baseURL,
}) => {
  await createExample(page, baseURL)

  const entry = page
    .locator(
      '[data-resume-page] [data-section=project_experience] [data-template-entry]',
    )
    .first()

  await entry.getByText('校园活动报名系统').first().click()

  const mark = page.locator('[data-paper-focus]')

  await expect(mark).toHaveCount(1)
  await expect(mark).toHaveCSS('pointer-events', 'none')

  await expect(
    page.locator('[data-resume-document] [data-paper-focus]'),
  ).toHaveCount(0)

  for (const width of [1024, 1640]) {
    await page.setViewportSize({ width, height: 860 })

    await expect
      .poll(async () => {
        const target = await entry.boundingBox()
        const frame = await mark.boundingBox()

        return (
          target &&
          frame &&
          Math.abs(frame.x - target.x + 8) < 1 &&
          Math.abs(frame.width - target.width - 16) < 1 &&
          frame.y < target.y &&
          frame.y + frame.height > target.y + target.height
        )
      })
      .toBe(true)
  }

  await page.emulateMedia({ media: 'print' })
  await expect(mark).toBeHidden()
  await page.emulateMedia({ media: 'screen' })
  await page.getByRole('tab', { name: '排版' }).click()
  await expect(mark).toHaveCount(0)
  await page.getByRole('tab', { name: '编辑', exact: true }).click()
  await expect(mark).toBeVisible()
})
