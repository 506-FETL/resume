import { createHash } from 'node:crypto'
import { test, expect, type Page } from '../../support/playwright/test'
import { createExample } from '../../support/playwright/editor-example'
import { definition, metadata } from '../../support/playwright/template'

async function serveChoices(page: Page) {
  const id = 'editor-preview'

  const second = {
    ...metadata,
    templateId: id,
    name: '双栏候选',
    category: { ...metadata.category, layout: '双栏' },
    previews: metadata.previews.map((preview) => ({
      ...preview,
      templateId: id,
    })),
  }

  const content = JSON.stringify({ ...definition, templateId: id })
  const content_hash = createHash('sha256').update(content).digest('hex')
  const api = 'https://p0.invalid/rest/v1/official_resume_template_'

  await page.route('**/rpc/official_resume_template_facets*', (route) =>
    route.fulfill({
      json: { styles: [metadata.category.style], layouts: ['单栏', '双栏'] },
    }),
  )

  await page.route(api + 'catalog?*', (route) => {
    const params = new URL(route.request().url()).searchParams

    const rows = [metadata, second].filter((item) => {
      const layout = params.get('layout')
      const template = params.get('template_id')

      return (
        (!layout || layout === 'eq.' + item.category.layout) &&
        (!template || template === 'eq.' + item.templateId)
      )
    })

    return route.fulfill({
      json: rows.map((item) => ({
        metadata: item,
        listed: true,
        name: item.name,
      })),
    })
  })

  await page.route(api + 'versions?*', (route) =>
    new URL(route.request().url()).searchParams.get('template_id') ===
    'eq.' + id
      ? route.fulfill({ json: [{ content, content_hash }] })
      : route.fallback(),
  )
}

for (const width of [320, 667, 1440]) {
  test(
    '模板与整页预览始终同屏，可筛选、放大、取消、应用并撤销 ' + width,
    async ({ page, baseURL }) => {
      await page.setViewportSize({
        width,
        height: width === 320 ? 655 : width === 667 ? 375 : 900,
      })

      await createExample(page, baseURL, serveChoices)
      await page.getByRole('tab', { name: '排版' }).click()

      const trigger = page.getByRole('button', { name: '更换模板' })

      if (width === 1440) {
        await page.route(
          '**/rpc/official_resume_template_facets*',
          (route) => route.fulfill({ status: 400, json: {} }),
          { times: 1 },
        )
      }

      await trigger.click()

      const dialog = page.getByRole('dialog', { name: '更换模板' })

      const button = (name: string) =>
        dialog.getByRole('button', { name, exact: true })

      const viewport = dialog.getByTestId('template-preview-viewport')
      const gallery = dialog.getByTestId('template-switch-gallery')

      const paper = viewport
        .locator(
          '[data-template-switch-frame][aria-hidden="false"] [data-resume-page]',
        )
        .first()

      await expect(button('当前正在使用')).toBeDisabled()
      await expect(button('预览验收模板')).toBeVisible()
      await expect(paper).toBeInViewport({ ratio: 0.99 })

      await expect
        .poll(() =>
          viewport.evaluate((el) => el.scrollHeight - el.clientHeight),
        )
        .toBe(0)

      await expect(dialog).toHaveCSS('overflow', 'hidden')

      expect(
        await dialog.evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBe(0)

      await expect(button('取消')).toBeInViewport({ ratio: 1 })
      await expect(button('放大预览')).toHaveCSS('cursor', 'pointer')

      const area = (await viewport.boundingBox())!
      const list = (await gallery.boundingBox())!

      if (width === 320)
        expect(list.y).toBeGreaterThanOrEqual(area.y + area.height - 1)
      else expect(area.x).toBeGreaterThanOrEqual(list.x + list.width - 1)

      await button('放大预览').click()

      await expect
        .poll(async () => (await paper.boundingBox())?.height)
        .toBeGreaterThan(area.height)

      await button('适应整页').click()
      await expect(paper).toBeInViewport({ ratio: 0.99 })

      if (width === 1440) await button('重新加载筛选选项').click()

      await dialog.getByRole('combobox', { name: '模板排版' }).click()
      await page.getByRole('option', { name: '双栏', exact: true }).click()
      await expect(button('预览验收模板')).toHaveCount(0)
      await expect(button('预览双栏候选')).toBeVisible()
      await button('预览双栏候选').click()
      await expect(button('应用模板')).toBeEnabled()
      await expect(dialog).not.toContainText('不展示照片')

      await expect(
        viewport.locator(
          '[data-template-switch-frame="editor-preview"][aria-hidden=false]',
        ),
      ).toBeVisible()

      await button('取消').click()
      await expect(trigger).toBeFocused()

      const group = page.getByRole('region', { name: '模板与配色' })

      await expect(group).toContainText('验收模板')
      await trigger.click()
      await expect(button('预览双栏候选')).toBeVisible()
      await button('预览双栏候选').click()
      await button('应用模板').click()
      await expect(group).toContainText('双栏候选')
      await page.getByRole('button', { name: '撤销', exact: true }).click()
      await expect(group).toContainText('验收模板')
    },
  )
}
