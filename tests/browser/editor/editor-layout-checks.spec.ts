import { test, expect } from '../../support/playwright/test'
import {
  createExample,
  expectLocalSave,
} from '../../support/playwright/editor-example'

for (const width of [320, 1440]) {
  test(
    '排版调整、精细输入、模板回焦与设置读回 ' + width,
    async ({ page, baseURL }) => {
      await page.setViewportSize({ width, height: 800 })

      await page.emulateMedia({
        reducedMotion: width === 320 ? 'reduce' : 'no-preference',
      })

      await createExample(page, baseURL)

      const layout = page.getByRole('tab', { name: '排版', exact: true })

      const button = (name: string) =>
        page.getByRole('button', { name, exact: true })

      await layout.click()
      await button('商务蓝').click()
      await expect(button('商务蓝')).toHaveAttribute('aria-pressed', 'true')

      const family = page.getByRole('combobox', { name: '字体样式' })

      await family.click()
      await page.getByRole('option', { name: '思源宋体' }).click()

      const slider = (name: string) =>
        page.getByRole('slider', { name, exact: true })

      for (const label of ['字号', '栏目间距', '行间距', '页面边距']) {
        const before = Number(await slider(label).getAttribute('aria-valuenow'))

        await button('增大' + label).click()

        expect(
          Number(await slider(label).getAttribute('aria-valuenow')),
        ).toBeGreaterThan(before)

        await button('减小' + label).click()

        await expect(slider(label)).toHaveAttribute(
          'aria-valuenow',
          String(before),
        )
      }

      await slider('字号').press('ArrowRight')

      const size = await slider('字号').getAttribute('aria-valuenow')

      await button('精细调整').click()

      const field = page.getByRole('textbox', { name: '行间距' })

      await field.fill('4')
      await expect(button('确认')).toBeDisabled()
      await field.fill('1.75')
      await button('确认').click()
      await expect(slider('行间距')).toHaveAttribute('aria-valuenow', '1.75')

      for (let i = 0; i < 2; i++) {
        await button('更换模板').click()

        const dialog = page.getByRole('dialog', { name: '更换模板' })

        await expect(dialog).toHaveCount(1)
        await page.keyboard.press('Escape')
        await expect(button('更换模板')).toBeFocused()
      }

      await expectLocalSave(page)

      await page.reload()
      await button('编辑简历').click({ timeout: 12000 })
      await layout.click()
      await expect(button('商务蓝')).toHaveAttribute('aria-pressed', 'true')
      await expect(slider('行间距')).toHaveAttribute('aria-valuenow', '1.75')
      await expect(slider('字号')).toHaveAttribute('aria-valuenow', size!)
      await expect(family).toContainText('思源宋体')
    },
  )

  test(
    '检查可逐处查看、保留、筛选、恢复与定位 ' + width,
    async ({ page, baseURL }) => {
      await page.setViewportSize({ width, height: 800 })
      await createExample(page, baseURL)
      await page.getByRole('tab', { name: /检查/ }).click()

      const panel = page.locator('[data-resume-check-panel]')

      const button = (name: string | RegExp) =>
        panel.getByRole('button', { name })

      await button('重新检查').click()

      const first = panel.locator('[data-slot=accordion-trigger]').first()

      await first.click()
      await button('下一处').click()
      await expect(panel.getByText(/第 2 \/ /)).toBeVisible()
      await button('确认无误').click()
      await button(/已处理 1/).click()
      await expect(first).toHaveAttribute('aria-expanded', 'true')
      await button('恢复提醒').click()
      await button(/全部 /).click()

      await expect(
        panel.getByRole('link', { name: /登录后使用 AI/ }),
      ).toHaveAttribute('href', /^\/login\?redirect=/)

      await expect
        .poll(() => panel.evaluate((e) => e.scrollWidth - e.clientWidth))
        .toBe(0)

      await button('修改').first().click()

      await expect(
        page.getByRole('tab', { name: '编辑', exact: true }),
      ).toHaveAttribute('aria-selected', 'true')
    },
  )
}

test('快速切换时只显示当前面板，缺项展开不再延迟插入定位提示', async ({
  page,
  baseURL,
}) => {
  await createExample(page, baseURL)

  const selector = page.getByRole('combobox', { name: '切换栏目' })

  await selector.click()

  const project = page.getByRole('option', { name: '项目经验' })

  await expect(project.locator('svg').first()).toBeVisible()
  await project.click()

  const name = page.getByRole('textbox', { name: '项目名称' })

  await name.fill('')
  await name.blur()

  const workspace = page
    .locator('[data-resume-check-workspace]:visible')
    .first()

  for (const mode of ['layout', 'edit', 'checks', 'layout', 'checks']) {
    const tab = workspace.locator('[data-check-mode="' + mode + '"]')

    await tab.click()
    await expect(tab).toHaveAttribute('aria-selected', 'true')

    const visible = await workspace.evaluate(async (root) => {
      await new Promise(requestAnimationFrame)

      return [...root.querySelectorAll('[role=tabpanel]')]
        .filter((node) => getComputedStyle(node).visibility === 'visible')
        .map((node) => node.getAttribute('data-state'))
    })

    expect(visible).toEqual(['active'])
  }

  const issue = workspace
    .locator('[data-slot=accordion-item]')
    .filter({ hasText: '还没填写项目名称' })
    .first()

  const heading = issue.locator('[data-slot=accordion-trigger]')

  for (let i = 0; i < 2; i++) {
    await heading.click()
    await expect(issue.getByRole('button', { name: '前往修改' })).toBeVisible()

    await issue.evaluate(async (row) => {
      await Promise.allSettled(
        row
          .getAnimations({ subtree: true })
          .map((animation) => animation.finished),
      )
    })

    await expect(issue.getByRole('status')).toHaveCount(0)

    if (!i) await heading.click()
  }

  await issue.getByRole('button', { name: '前往修改' }).click()
  await expect(name).toHaveValue('')
})
