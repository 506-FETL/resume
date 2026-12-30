import { expect, test } from '../../support/playwright/test'
import { readFile } from 'node:fs/promises'
import { setupNetwork } from '../../support/playwright/network'

const api = 'https://p0.invalid'

const sample = [
  '林晓云',
  'lin@example.com',
  '工作经历',
  '青山科技 | 前端开发 | 2024.05 至今',
  '维护组件库',
]

test.beforeEach(async ({ page, baseURL }) => {
  await setupNetwork(page, baseURL)

  await page.route(api + '/rest/v1/rpc/get_app_github_stars', (route) =>
    route.fulfill({ json: null }),
  )
})

test('改用空白稿前可以保留已输入的导入草稿', async ({ page }) => {
  await page.goto('/workspace')
  await page.getByRole('button', { name: '导入旧简历' }).click()

  const dialog = page.getByRole('dialog')

  await dialog.getByRole('button', { name: '粘贴文字' }).click()

  const text = dialog.getByRole('textbox', { name: '简历内容' })

  await text.fill(sample.join('\n'))
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await page.getByRole('button', { name: '新建空白简历' }).click()

  const blank = dialog.getByRole('button', { name: /新建空白简历/ })

  await blank.click()
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(blank).toBeFocused()
  await blank.click()
  await page.getByRole('button', { name: '保留草稿' }).click()
  await expect(blank).toBeFocused()
  await dialog.getByRole('button', { name: '继续导入' }).click()
  await expect(text).toHaveValue(sample.join('\n'))
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await page.getByRole('button', { name: '从示例开始' }).click()
  await dialog.getByRole('button', { name: /从示例开始/ }).click()
  await page.getByRole('button', { name: '清除并继续' }).click()
  await expect(dialog.getByRole('heading', { name: '选择示例' })).toBeVisible()
})

test('另一个窗口修改导入草稿后，旧窗口提交不留下孤立的原文', async ({
  page,
}) => {
  await page.goto('/workspace')
  await page.getByRole('button', { name: '导入旧简历' }).click()

  const dialog = page.getByRole('dialog')

  const button = (name: string) =>
    dialog.getByRole('button', { name, exact: true })

  await button('粘贴文字').click()

  await dialog
    .getByRole('textbox', { name: '简历内容' })
    .fill(sample.join('\n'))

  await button('导入').click()
  await button('选择模板').click()
  await button('选择验收模板').click()
  await button('下一步').click()
  await expect(button('创建简历')).toBeEnabled()

  await page.evaluate(async () => {
    const path = '/src/modules/resume/creation/adapters/drafts.ts'
    const other = await (await import(path)).openImportDraft('guest')

    await other.save({ ...other.draft, displayName: '最新草稿' })
  })

  await button('创建简历').click()
  await expect(dialog.getByText(/这份草稿已在其他窗口修改/)).toBeVisible()

  const saved = await page.evaluate(async () => {
    const path = '/src/lib/data/preparation-database.ts'
    const db = await (await import(path)).preparationDatabase()

    return {
      name: (await db.get('drafts', 'guest')).displayName,
      records: await db.count('records'),
    }
  })

  expect(saved).toEqual({ name: '最新草稿', records: 0 })
})

test('下载的备份能恢复为另一份本地简历，错误文件不写库', async ({ page }) => {
  await page.goto('/resume')

  const button = (name: string) =>
    page.getByRole('button', { name, exact: true })

  await button('创建简历').click()

  const dialog = page.getByRole('dialog')

  await dialog.getByRole('button', { name: /新建空白简历/ }).click()
  await button('选择验收模板').click()
  await button('下一步').click()
  await dialog.getByRole('textbox', { name: '简历名称' }).fill('备份用简历')
  await dialog.getByRole('button', { name: '创建简历', exact: true }).click()

  const name = page.getByRole('textbox', { name: /姓名/ })

  await expect(name).toBeVisible({ timeout: 15000 })
  await name.fill('林知秋')
  await expect(page.getByText('有未保存的更改')).toBeVisible()
  await expect(page.getByText(/已保存到本地/)).toBeVisible({ timeout: 10000 })
  await page.goto('/resume')

  const download = page.waitForEvent('download', { timeout: 8000 })

  await button('备份').click()

  const bytes = await readFile(await (await download).path())
  const source = JSON.parse(bytes.toString())

  expect(source.data.basics.name).toBe('林知秋')
  expect(source).not.toHaveProperty('resume_id')
  await button('创建简历').click()
  await dialog.getByRole('button', { name: /导入旧简历/ }).click()

  const input = dialog.locator('input[type=file]')

  await expect(input).toHaveCount(1)
  await expect(input).toHaveAttribute('accept', '.pdf,.docx,.json')

  await input.setInputFiles({
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{}'),
  })

  await expect(dialog.getByText(/备份格式不正确/)).toBeVisible()

  const chooser = page.waitForEvent('filechooser')

  await dialog.getByRole('button', { name: '选择文件' }).click()

  await (
    await chooser
  ).setFiles({
    name: 'resume.JSON',
    mimeType: 'application/json',
    buffer: bytes,
  })

  await expect(page).toHaveURL(/resume\/editor/)

  if (!(await name.isVisible())) await button('编辑简历').click()

  await expect(name).toHaveValue('林知秋')
  await page.goto('/resume')
  await expect(page.locator('[data-resume-row]')).toHaveCount(2)
})
