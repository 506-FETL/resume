import { expect, test } from '../../support/playwright/test'
import { gallery } from './template-gallery'
import { metadata } from '../../support/playwright/template'

test('慢页面分包不阻塞指定模板查询，返回列表后才取其他卡片', async ({
  page,
  baseURL,
}) => {
  const { details, offsets } = await gallery(page, baseURL)
  const exampleRequests: string[] = []
  const previewScripts = new Set<string>()

  await page.setViewportSize({ width: 390, height: 844 })

  page.on('request', (r) => {
    const path = new URL(r.url()).pathname

    if (
      path.endsWith('/preview-dialog/content.tsx') ||
      path.endsWith('/ui/drawer.tsx')
    )
      previewScripts.add(path)
    if (r.url().includes('official_resume_example_versions?'))
      exampleRequests.push(r.url())
  })

  let release!: () => void

  const gate = new Promise<void>((resolve) => {
    release = resolve
  })

  await page.route('**/src/pages/template/index.tsx*', async (route) => {
    await gate
    await route.continue()
  })

  try {
    await page.goto('/template?preview=default', { waitUntil: 'commit' })

    await expect
      .poll(
        () =>
          details.some((url) =>
            url.includes('official_resume_template_versions'),
          ),
        { timeout: 6500 },
      )
      .toBe(true)

    await expect.poll(() => exampleRequests.length).toBe(1)
    await expect.poll(() => previewScripts.size, { timeout: 2500 }).toBe(2)
    expect(offsets).toEqual([])
  } finally {
    release()
  }

  const dialog = page.getByRole('dialog')

  await expect(dialog.getByRole('button', { name: '使用此模板' })).toBeVisible()

  expect(
    details.filter((url) => url.includes('official_resume_template_catalog')),
  ).toHaveLength(1)

  expect(offsets).toEqual([])
  await dialog.getByRole('button', { name: '关闭预览' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.locator('[data-template-gallery-grid]')).toBeVisible()
  expect(offsets.filter((offset) => offset === 0)).toHaveLength(1)
})

for (const width of [390, 1440]) {
  test(
    '指定模板先于筛选项打开，关闭后焦点回到目录 ' + width,
    async ({ page, baseURL }) => {
      await page.setViewportSize({ width, height: 844 })
      await gallery(page, baseURL)

      let release!: () => void

      const gate = new Promise<void>((resolve) => {
        release = resolve
      })

      await page.route(
        '**/rpc/official_resume_template_facets*',
        async (route) => {
          await gate
          await route.fallback()
        },
      )

      const dialog = page.getByRole('dialog')
      const heading = page.locator('.template-directory header h1')
      const filter = page.locator('.template-directory header button').first()

      try {
        await page.goto('/template?preview=default')
        await expect(dialog).toBeVisible()
        await expect(filter).toHaveCount(0)

        if (width === 1440) {
          release()
          await expect(filter).toBeVisible()
        }

        await page.keyboard.press('Escape')
        await expect(dialog).toBeHidden()
        await expect(width === 1440 ? filter : heading).toBeFocused()
      } finally {
        release()
      }

      await expect(filter).toBeVisible()
      await expect(width === 1440 ? filter : heading).toBeFocused()
    },
  )

  test(
    '指定模板不依赖第一页且可正常关闭 ' + width,
    async ({ page, baseURL }) => {
      await page.setViewportSize({ width, height: 844 })

      const { rows, details, offsets } = await gallery(page, baseURL)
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
      expect(offsets).toEqual([])
      await page.keyboard.press('Escape')
      await expect(dialog).toBeHidden()

      await expect(
        page.locator('.template-directory header button').first(),
      ).toBeFocused()

      await expect(page.locator('[data-template-gallery-grid]')).toBeVisible()
      await expect(dialog).toHaveCount(0)
      expect(offsets.filter((offset) => offset === 0)).toHaveLength(1)
    },
  )
}

test('模板加载失败可重试，下架后不打开其他模板', async ({ page, baseURL }) => {
  const { offsets } = await gallery(page, baseURL)

  let fail = true

  await page.route('**/official_resume_template_catalog?*', (route) =>
    fail
      ? route.fulfill({ status: 503, json: [] })
      : route.fulfill({ json: [{ listed: false, metadata }] }),
  )

  await page.goto('/template?preview=default')
  await expect(page.getByText('暂时无法打开指定模板。')).toBeVisible()
  await expect(page.locator('[data-template-gallery-grid]')).toBeVisible()
  expect(offsets.filter((offset) => offset === 0)).toHaveLength(1)
  fail = false
  await page.getByRole('alert').getByRole('button', { name: '重试' }).click()
  await expect(page.getByText(/这套模板已下架/)).toBeVisible()
  await page.getByRole('alert').getByRole('button', { name: '关闭' }).click()
  await expect(page).toHaveURL(/\/template$/)
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('拒绝重复或非法的模板 ID', async ({ page, baseURL }) => {
  const { details, offsets } = await gallery(page, baseURL)

  for (const query of ['preview=default&preview=other', 'preview=..']) {
    await page.goto('/template?' + query)
    await expect(page).toHaveURL(/\/template$/)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.locator('[data-template-gallery-grid]')).toBeVisible()
  }

  expect(details).toEqual([])
  expect(offsets.length).toBeGreaterThan(0)
})
