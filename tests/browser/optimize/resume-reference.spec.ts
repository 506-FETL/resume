import { expect, test } from '../../support/playwright/test'
import { openTools } from './optimize-fixture'

test('长篇原文按经历选择，完整显示和编辑全部内容，不逐段翻页', async ({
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
    await page.getByRole('button', { name: /按岗位改写/ }).click()
    await expect(panel.getByRole('tab')).toHaveCount(3)

    const trigger = await picker.boundingBox()

    await picker.click()

    const list = page.getByRole('listbox')

    await expect(list.getByRole('option')).toHaveCount(2)
    await expect(list).not.toContainText('接口联调')

    const box = await list.boundingBox()

    expect(box!.width).toBeLessThanOrEqual(trigger!.width + 1)

    expect(box!.height).toBeLessThan(260)
    await list.getByRole('option', { name: /实习经历/ }).click()
    await expect(picker).toBeFocused()

    const original = panel.getByLabel('经历原文', { exact: true })

    await expect(original.getByRole('listitem')).toHaveText(lines)
    await panel.getByRole('button', { name: '编辑经历' }).click()

    const draft = panel.locator('[contenteditable=true]').first()

    await expect(draft).toContainText(lines[19])
    await draft.fill('新的实习草稿')
    await picker.click()
    await list.getByRole('option', { name: /工作经历/ }).click()
    await expect(original).toContainText('用 React 实现商品检索')
    await picker.click()
    await list.getByRole('option', { name: /实习经历/ }).click()
    await expect(draft).toHaveText('新的实习草稿')
    await panel.getByRole('button', { name: '取消' }).click()
    await page.keyboard.press('Escape')
    await expect(panel).toHaveCount(0)
  }
})
