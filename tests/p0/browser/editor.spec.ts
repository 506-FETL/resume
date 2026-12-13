import { expect, test } from '@playwright/test'
import { setupNetwork } from './page'

test('游客在我的简历中创建简历，编辑姓名后自动保存，刷新读回表单和预览', async ({
  page,
  baseURL,
}) => {
  await setupNetwork(page, baseURL)
  await page.goto('/resume')
  await page.getByRole('button', { name: '打开创建简历表单' }).click()

  const dialog = page.getByRole('dialog', { name: '创建简历' })

  await dialog.getByRole('button', { name: /从零整理经历/ }).click()
  await dialog.getByRole('button', { name: '选择模板' }).click()
  await dialog.getByRole('button', { name: '选择验收模板' }).click()
  await dialog.getByRole('button', { name: '下一步' }).click()
  await dialog.getByRole('textbox', { name: '简历名称' }).fill('编辑器验收')
  await dialog.getByRole('button', { name: '创建简历', exact: true }).click()

  await expect(page).toHaveURL(/\/resume\/editor/)

  const name = page.getByRole('textbox', { name: '您的姓名' })

  await expect(name).toHaveValue('示例用户', { timeout: 15000 })
  await name.fill('林知秋')
  await expect(page.getByText('有未保存的更改')).toBeVisible()
  await expect(page.getByText(/已保存到本地/)).toBeVisible({ timeout: 10000 })
  await page.reload()

  const preview = page
    .getByRole('region', { name: '页面内容' })
    .getByText('林知秋', { exact: true })

  await expect(preview).toBeVisible({ timeout: 15000 })
  await page.getByRole('button', { name: '编辑简历', exact: true }).click()
  await expect(name).toHaveValue('林知秋')
})
