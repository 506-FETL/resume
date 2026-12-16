import { expect, test } from '@playwright/test'
import { gallery } from './template-gallery'
import { metadata } from './template'

for (const width of [390, 1440]) {
  test(
    '指定模板不依赖第一页且可正常关闭 ' + width,
    async ({ page, baseURL }) => {
      await page.setViewportSize({ width, height: 844 })

      const { rows, details } = await gallery(page, baseURL)
      const templateId = 'square-date-rail'

      await page.route('**/official_resume_template_catalog?*', (route) =>
        route.fulfill({
          json: [
            {
              listed: true,
              metadata: {
                ...metadata,
                templateId,
                name: '方点日期轴',
                previews: metadata.previews.map((p) => ({ ...p, templateId })),
              },
            },
          ],
        }),
      )

      await page.goto('/resume-examples/customer-success')
      await page.getByRole('link', { name: '使用模板' }).click()

      const dialog = page.getByRole('dialog')

      await expect(
        dialog.getByRole('heading', { name: '方点日期轴' }),
      ).toBeVisible()

      await expect(page).toHaveURL(/\/template$/)

      expect(
        details
          .filter((s) => s.includes('template_catalog'))
          .map((s) => new URL(s).searchParams.get('template_id')),
      ).toEqual(['eq.' + templateId])

      expect(rows.some((row) => row.template_id === templateId)).toBe(false)
      await page.keyboard.press('Escape')
      await expect(dialog).toBeHidden()

      await expect(
        page.locator('.template-directory header button').first(),
      ).toBeFocused()
    },
  )
}

test('模板加载失败可重试，下架后不打开其他模板', async ({ page, baseURL }) => {
  await gallery(page, baseURL)

  let fail = true

  await page.route('**/official_resume_template_catalog?*', (route) =>
    fail
      ? route.fulfill({ status: 503, json: [] })
      : route.fulfill({ json: [{ listed: false, metadata }] }),
  )

  await page.goto('/template?preview=default')
  await expect(page.getByText('暂时无法打开指定模板。')).toBeVisible()
  fail = false
  await page.getByRole('alert').getByRole('button', { name: '重试' }).click()
  await expect(page.getByText(/这套模板已下架/)).toBeVisible()
  await page.getByRole('alert').getByRole('button', { name: '关闭' }).click()
  await expect(page).toHaveURL(/\/template$/)
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('拒绝重复或非法的模板 ID', async ({ page, baseURL }) => {
  const { details } = await gallery(page, baseURL)

  for (const query of ['preview=default&preview=other', 'preview=..']) {
    await page.goto('/template?' + query)
    await expect(page).toHaveURL(/\/template$/)
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }

  expect(details).toEqual([])
})
