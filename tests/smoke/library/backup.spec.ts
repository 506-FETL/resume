import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { createExample } from '../../support/playwright/editor-example'

test.use({ hasTouch: true })

test('移动菜单的备份分包失败提示刷新后重试，下载的文件能直接还原', async ({
  page,
  baseURL,
}) => {
  await createExample(page, baseURL)
  await page.setViewportSize({ width: 767, height: 940 })

  let attempts = 0
  let downloads = 0
  let uploads = 0

  page.on('download', () => downloads++)

  page.on('request', (request) => {
    if (request.url().includes('/functions/v1/resume-import')) uploads++
  })

  await page.route('**/assets/backup-*.js*', (route) =>
    ++attempts === 1 ? route.abort() : route.continue(),
  )

  await page.goto('/resume')

  const rows = page.locator('[data-resume-row]')
  const menu = page.getByRole('button', { name: '简历更多操作' })

  const save = async () => {
    await menu.tap()
    await page.getByRole('menuitem', { name: '下载备份' }).tap()
    await expect(menu).toBeFocused()
  }

  await expect(rows).toHaveCount(1)

  const original = await rows.getAttribute('data-resume-row')

  expect(attempts).toBe(0)
  await save()
  await expect(page.getByText(/备份失败，请刷新页面/)).toBeVisible()
  expect(downloads).toBe(0)
  expect(attempts).toBe(1)

  await page.reload()

  const pending = page.waitForEvent('download', { timeout: 8000 })

  await save()

  const download = await pending
  const bytes = await readFile(await download.path())
  const backup = JSON.parse(bytes.toString())

  expect(backup.data.basics.name).toBe('示例用户')
  expect(backup).not.toHaveProperty('resume_id')
  expect(downloads).toBe(1)
  expect(attempts).toBe(2)
  await page.getByRole('button', { name: '创建简历', exact: true }).tap()

  const dialog = page.getByRole('dialog')

  await dialog.getByRole('button', { name: /导入旧简历/ }).tap()

  const choose = dialog.getByRole('button', { name: '选择文件' })
  const file = dialog.locator('input[type=file]')

  await choose.focus()
  await file.dispatchEvent('cancel', { bubbles: true })
  await expect(choose).toBeFocused()
  await expect(dialog.getByRole('alert')).toHaveCount(0)

  const chooser = page.waitForEvent('filechooser')

  await choose.tap()

  await (
    await chooser
  ).setFiles({
    name: download.suggestedFilename(),
    mimeType: 'application/json',
    buffer: bytes,
  })

  await expect(page).toHaveURL(/resume\/editor/)
  expect(attempts).toBe(2)
  await page.goto('/resume')
  await expect(rows).toHaveCount(2)

  const ids = await rows.evaluateAll((cards) =>
    cards.map((card) => card.getAttribute('data-resume-row')),
  )

  expect(ids).toContain(original)
  expect(new Set(ids).size).toBe(2)
  expect(uploads).toBe(0)
})
