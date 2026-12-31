import { expect, type Page } from '@playwright/test'
import { setupNetwork } from './network'

export async function createExample(
  page: Page,
  baseURL?: string,
  configure?: (page: Page) => Promise<void>,
) {
  await setupNetwork(page, baseURL)
  await configure?.(page)
  await page.goto('/resume')
  await page.getByRole('button', { name: /创建简历/ }).click()

  const dialog = page.getByRole('dialog', { name: '创建简历' })

  await dialog.getByRole('button', { name: /从示例开始/ }).click()

  const chooseTemplate = dialog.getByRole('button', { name: '选择模板' })

  await expect(chooseTemplate).toBeVisible()

  // 示例加载后外框还会变高，等按钮移到最终位置再真实点按。
  await dialog.evaluate(async (element) => {
    await new Promise(requestAnimationFrame)

    await Promise.allSettled(
      element.getAnimations().map((animation) => animation.finished),
    )
  })

  await chooseTemplate.click()
  await dialog.getByRole('button', { name: '选择验收模板' }).click()
  await dialog.getByRole('button', { name: '下一步' }).click()
  await dialog.getByRole('textbox', { name: '简历名称' }).fill('编辑器验收')
  await dialog.getByRole('button', { name: '创建简历', exact: true }).click()

  await expect(page).toHaveURL(/\/resume\/editor/)

  const name = page.getByRole('textbox', { name: /姓名/ })

  const edit = page.getByRole('button', { name: '编辑简历', exact: true })

  await expect(name.or(edit).filter({ visible: true }).first()).toBeVisible({
    timeout: 15000,
  })

  if (!(await name.isVisible())) await edit.click()

  await expect(name).toHaveValue('示例用户', { timeout: 15000 })

  return name
}

// 上一次的「已保存」在退场时仍可见，只有当前状态能作为刷新读回的依据。
export async function expectLocalSave(page: Page) {
  const saved = page
    .getByRole('status')
    .locator(':scope > :not([inert])')
    .filter({ hasText: '已保存到本地' })

  await expect(saved).toBeVisible({ timeout: 10000 })
}
