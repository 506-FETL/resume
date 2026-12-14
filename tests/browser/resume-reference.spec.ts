import { expect, test } from '@playwright/test'
import { openTools } from './optimize-fixture'

test('长篇原文按经历选择，完整显示和引用全部内容，不逐段翻页', async ({
  page,
  baseURL,
}) => {
  const lines = Array.from(
    { length: 20 },
    (_, i) => '第' + (i + 1) + '段，完成接口联调' + '与验证'.repeat(15),
  )

  await openTools(page, baseURL, (cloud) => {
    const internship = cloud.config.internship_experience.items[0]

    internship.companyName = '山间科技' + '（华东）'.repeat(25)
    internship.internshipInfo = lines
      .map((line) => '<p>' + line + '</p>')
      .join('')
    cloud.config.job_intent.jobIntent = '全栈开发'
  })

  const panel = page.getByRole('dialog')
  const picker = panel.getByLabel('选择经历原文')

  for (const width of [1240, 320]) {
    await page.setViewportSize({ width, height: 820 })
    await page.getByRole('button', { name: /岗位内容参考/ }).click()
    await expect(panel.getByLabel('目标岗位')).toContainText('全栈开发')
    await picker.click()

    const list = page.getByRole('listbox')

    await expect(list.getByRole('option')).toHaveCount(2)
    await expect(list).not.toContainText('接口联调')

    const box = await list.boundingBox()

    expect(box!.width).toBeLessThanOrEqual(
      (await picker.boundingBox())!.width + 1,
    )

    expect(box!.height).toBeLessThan(260)
    await list.getByRole('option', { name: /实习经历/ }).click()
    await expect(picker).toBeFocused()

    const original = panel.locator('blockquote')
    const fullText = lines.join('\n')

    await expect(panel.getByLabel('下一段')).toHaveCount(0)
    await expect(panel.getByLabel('在这段经历中查找')).toHaveCount(0)
    await expect(original).toHaveText(fullText)
    expect(await original.textContent()).toBe(fullText)
    await expect(original).toHaveCSS('white-space', 'pre-wrap')

    expect(
      await original.evaluate((el) => el.scrollHeight - el.clientHeight),
    ).toBeLessThanOrEqual(1)

    const draft = panel.getByLabel('我的草稿')

    await draft.fill('已有草稿')
    await panel.getByRole('button', { name: '引用原文' }).click()
    await expect(draft).toHaveValue('已有草稿\n' + fullText)
    await expect(draft).toBeFocused()
    await picker.click()
    await list.getByRole('option', { name: /工作经历/ }).click()

    await expect(original).toHaveText(
      '用 React 实现商品检索。\n重构 React 组件库。',
    )

    await page.keyboard.press('Escape')
    await expect(panel).toHaveCount(0)
  }
})
